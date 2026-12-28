import type { Context } from '@earendil-works/chord/context';
import {
  type ToolExecutionApi,
  defineExtension,
  section,
} from '@earendil-works/pi-durable';
import {
  arr,
  bool,
  int,
  obj,
  opt,
  str,
  type ApprovalRequest,
  type Mac,
  type NetworkMode,
  type ToolDetails,
  applyEdits,
  begin,
  caught,
  defaultNetwork,
  errorMessage,
  failure,
  labTool,
  listing,
  readTool,
  once,
  requestApproval,
  page,
  text,
  userDocs,
  whenApproved,
} from '@lab/harness';

import { assertNever } from '../assert';
import { requireOwner } from '../core/records';
import { macOf } from './mac';
import { preparePicture, readPicture } from './pictures';
import {
  MAX_READ_BYTES,
  type UnreadableFile,
  computerAvailable,
  isPdf,
  listFiles,
  readComputerFile,
  renderPage,
  runCommand,
  saveFile,
  searchFiles,
  uploadFile,
  writeFile,
} from './service';

const SANDBOX_OUTPUT_LENGTH = 100_000;

const WRITE_LENGTH = 1_000_000;

const networkNotes: Record<NetworkMode, string> = {
  full: 'It has full internet access.',
  none: 'It has no internet access.',
  registries:
    'Its internet access is limited to package registries such as PyPI, npm, GitHub, and crates.io.',
};

const DEFAULT_TIMEOUT_SECONDS = 120;

const PREVIEW_LENGTH = 10_000;

function previewed(value: string) {
  const left = value.length - PREVIEW_LENGTH;

  return left > 0
    ? `${value.slice(0, PREVIEW_LENGTH)}\n\n${left} more characters`
    : value;
}

type Changed = { durationMs?: number; exitCode?: number; path?: string };

async function changing<T extends Changed>(
  api: ToolExecutionApi,
  context: Context,
  request: (mac: Mac) => ApprovalRequest,
  run: () => ReturnType<typeof caught<T>>,
  check: () => Promise<string | undefined> = async () => undefined
) {
  const start = () =>
    caught<T>(async () => {
      await begin(api, context);

      return run();
    });

  const mac = await macOf(await requireOwner(api.conversationId));

  if (!mac?.ask) {
    return start();
  }

  if (api.callId.includes('/')) {
    return failure(
      'The user approves each change to their Mac first, which a script cannot ask for. Call this tool directly instead.'
    );
  }

  const problem = await check().catch(errorMessage);

  if (problem !== undefined) {
    return failure(problem);
  }

  return whenApproved(
    requestApproval(api, context, request(mac)),
    'The user declined this. Ask what they want instead.',
    start
  );
}

const path = str({
  description:
    'A path on the computer, relative to the working directory unless it starts with /.',
  maxLength: 1_000,
  minLength: 1,
});

const sandboxExec = labTool({
  name: 'sandbox_exec',
  description:
    "Run a shell command on the user's computer, starting in the working directory. Returns the exit code and the command's output.",
  callers: ['model'],
  replay: 'safe',
  parameters: obj({
    command: str({
      description: 'The shell command to run.',
      maxLength: 10_000,
      minLength: 1,
    }),
    timeout: opt(
      int({
        description: `Seconds before the command is killed. Defaults to ${DEFAULT_TIMEOUT_SECONDS}.`,
        maximum: 1_800,
        minimum: 1,
      })
    ),
  }),
  execute: ({ command, timeout }, api, context) =>
    changing<ToolDetails<'sandbox_exec'>>(
      api,
      context,
      ({ name }) => ({
        action: `Run a command on ${name}`,
        summary: [command],
      }),
      async () => {
        const run = await runCommand(api.conversationId, {
          command,
          onOutput: (chunk) => api.output(chunk),
          signal: context.abortSignal,
          timeoutMs: (timeout ?? DEFAULT_TIMEOUT_SECONDS) * 1_000,
        });

        const header = `Exit code ${run.exitCode}`;

        return {
          details: {
            durationMs: run.durationMs,
            exitCode: run.exitCode,
          },
          isError: run.exitCode !== 0,
          output: text(run.output ? `${header}\n\n${run.output}` : header),
        };
      }
    ),
});

function missing(target: string) {
  return `No file at ${target}.`;
}

function unreadable(target: string, file: UnreadableFile) {
  switch (file.kind) {
    case 'binary':
      return `${target} is a binary file of ${file.size} bytes. Save it to the library with sandbox_save to share it.`;
    case 'large':
      return `${target} is over ${file.limit} bytes, too large to read. Look at parts of it with sandbox_exec, for example with head or grep.`;
    default:
      return assertNever(file);
  }
}

async function showPage(
  { page: number = 1, path: target }: { page?: number; path: string },
  file: UnreadableFile,
  api: ToolExecutionApi,
  context: Context
) {
  const rendered = await renderPage(api.conversationId, {
    page: number,
    path: target,
    signal: context.abortSignal,
  });

  if ('reason' in rendered) {
    return text(
      `${unreadable(target, file)} Page ${number} could not be shown because ${rendered.reason}.`
    );
  }

  const picture = await preparePicture(
    rendered.content,
    'image/png',
    api,
    context
  );

  if (!picture) {
    return text(
      `${unreadable(target, file)} Page ${number} could not be shown because its picture could not be opened.`
    );
  }

  return [...text(`${target}\n\nPage ${number} of ${rendered.pages}`), picture];
}

async function showPicture(
  target: string,
  file: UnreadableFile,
  api: ToolExecutionApi,
  context: Context
) {
  const found = await readPicture(file.content);

  if (!found) {
    return text(unreadable(target, file));
  }

  if (file.kind === 'large' || found.large) {
    return text(
      `${target} is a picture too large to look at. Make a smaller copy with sandbox_exec and read that.`
    );
  }

  const picture = await preparePicture(file.content, found.type, api, context);

  if (!picture) {
    return text(
      `${unreadable(target, file)} It could not be shown because the picture is damaged.`
    );
  }

  return [...text(`${target} (${found.type}, ${file.size} bytes)`), picture];
}

const sandboxRead = readTool({
  name: 'sandbox_read',
  description:
    "Read a file from the user's computer: text in pages of characters, PNG, JPEG, GIF, and WebP files as pictures, and PDFs as a picture of one page at a time.",
  parameters: obj({
    offset: opt(
      int({ description: 'Character offset to continue from.', minimum: 0 })
    ),
    page: opt(
      int({
        description: 'The page of a PDF to look at. Defaults to 1.',
        minimum: 1,
      })
    ),
    path,
  }),
  execute: (args, api, context) =>
    caught<ToolDetails<'sandbox_read'>>(async () => {
      const file = await readComputerFile(api.conversationId, args.path);

      if (!file) {
        return failure(missing(args.path));
      }

      switch (file.kind) {
        case 'binary':
        case 'large':
          return {
            details: {
              path: args.path,
              ...(file.kind === 'binary' && { size: file.size }),
            },
            output: isPdf(file.content)
              ? await showPage(args, file, api, context)
              : await showPicture(args.path, file, api, context),
          };
        case 'text': {
          const shown = page(
            file.text,
            args.offset ?? 0,
            SANDBOX_OUTPUT_LENGTH,
            {
              ending: 'file',
              next: (end) =>
                `Call sandbox_read with offset ${end} to continue.`,
            }
          );

          return {
            details: {
              end: shown.end,
              passage: file.text.slice(shown.start, shown.start + 600),
              path: args.path,
              start: shown.start,
              total: shown.total,
            },
            output: text(shown.text),
          };
        }
        default:
          return assertNever(file);
      }
    }),
});

type Edit = { all?: boolean; new: string; old: string };

async function editedFile(
  conversationId: ToolExecutionApi['conversationId'],
  target: string,
  edits: Edit[]
) {
  const file = await readComputerFile(conversationId, target);

  if (!file) {
    return { error: missing(target) };
  }

  if (file.kind !== 'text') {
    return { error: unreadable(target, file) };
  }

  const edited = applyEdits(file.text, edits, MAX_READ_BYTES);

  return 'error' in edited
    ? { error: edited.error }
    : { content: `${file.mark}${edited.content}` };
}

function signed(value: string, sign: string) {
  return value
    ? value
        .split('\n')
        .map((line) => `${sign} ${line}`)
        .join('\n')
    : '';
}

function editSummary(edits: readonly Edit[]) {
  return edits
    .map((edit) =>
      [signed(edit.old, '-'), signed(edit.new, '+')].filter(Boolean).join('\n')
    )
    .join('\n\n');
}

const sandboxEdit = labTool({
  name: 'sandbox_edit',
  description:
    "Change part of a text file on the user's computer with small edits, each replacing text that appears exactly once unless it sets all. If any edit doesn't match, nothing is written.",
  callers: ['model', 'tools'],
  executionMode: 'sequential',
  replay: 'safe',
  parameters: obj({
    edits: arr(
      obj({
        all: opt(
          bool({ description: 'Replace every place the old text appears.' })
        ),
        new: str({
          description: 'The replacement text.',
          maxLength: WRITE_LENGTH,
        }),
        old: str({
          description:
            'Text that appears exactly once in the file, unless all is true.',
          maxLength: WRITE_LENGTH,
          minLength: 1,
        }),
      }),
      { maxItems: 50, minItems: 1 }
    ),
    path,
  }),
  execute: (args, api, context) => {
    const draft = () => editedFile(api.conversationId, args.path, args.edits);

    return changing<ToolDetails<'sandbox_edit'>>(
      api,
      context,
      ({ name }) => ({
        action: `Edit ${args.path} on ${name}`,
        summary: [previewed(editSummary(args.edits))],
      }),
      async () => {
        const edited = await draft();

        if (edited.error !== undefined) {
          return failure(edited.error);
        }

        const written = await writeFile(
          api.conversationId,
          args.path,
          edited.content
        );

        return {
          details: written,
          output: text(`Edited ${written.path}, now ${written.size} bytes.`),
        };
      },
      async () => (await draft()).error
    );
  },
});

const sandboxWrite = labTool({
  name: 'sandbox_write',
  description:
    "Write a text file on the user's computer, creating folders as needed and replacing any existing file. Use sandbox_edit to change part of a file.",
  callers: ['model', 'tools'],
  replay: 'safe',
  parameters: obj({
    content: str({
      description: 'The full file contents.',
      maxLength: WRITE_LENGTH,
    }),
    path,
  }),
  execute: (args, api, context) =>
    changing<ToolDetails<'sandbox_write'>>(
      api,
      context,
      ({ name }) => ({
        action: `Write ${args.path} on ${name}`,
        summary: [previewed(args.content) || 'An empty file.'],
      }),
      async () => {
        const written = await writeFile(
          api.conversationId,
          args.path,
          args.content
        );

        return {
          details: written,
          output: text(`Wrote ${written.size} bytes to ${written.path}.`),
        };
      }
    ),
});

const sandboxList = readTool({
  name: 'sandbox_list',
  description:
    "List files on the user's computer, two levels deep, with their sizes. Hidden files are left out.",
  parameters: obj({
    path: opt(path),
  }),
  execute: (args, api) =>
    caught(async () => {
      const files = await listFiles(api.conversationId, args.path ?? '.');

      return {
        details: { path: args.path ?? '.' },
        output: text(files || 'No files.'),
      };
    }),
});

const sandboxSearch = readTool({
  name: 'sandbox_search',
  description:
    "Search files on the user's computer. Pass a pattern to find matching lines, with their file and line number, a glob to find files by name, or both to search only those files.",
  parameters: obj({
    glob: opt(
      str({
        description: 'A file name pattern, like *.ts.',
        maxLength: 200,
        minLength: 1,
      })
    ),
    path: opt(path),
    pattern: opt(
      str({
        description:
          'A regular expression, matched against each line. Start it with (?i) to ignore case.',
        maxLength: 1_000,
        minLength: 1,
      })
    ),
  }),
  execute: ({ glob, path: target = '.', pattern }, api) =>
    caught<ToolDetails<'sandbox_search'>>(async () => {
      if (glob === undefined && pattern === undefined) {
        return failure('Pass a pattern, a glob, or both.');
      }

      const { lines, more } = await searchFiles(api.conversationId, {
        glob,
        path: target,
        pattern,
      });

      return {
        details: { count: lines.length, path: target },
        output: listing(lines, {
          empty: 'No matches.',
          line: (line) => line,
          note: more
            ? 'There are more matches. Search a smaller folder or a narrower pattern.'
            : undefined,
        }),
      };
    }),
});

const sandboxUpload = labTool({
  name: 'sandbox_upload',
  description:
    "Copy a file from the user's library onto the computer. Find library ids with library_search.",
  callers: ['model', 'tools'],
  replay: 'safe',
  parameters: obj({
    libraryId: int({ description: 'The library file id.', minimum: 1 }),
    path: opt(path),
  }),
  execute: (args, api, context) =>
    changing<ToolDetails<'sandbox_upload'>>(
      api,
      context,
      ({ name }) => ({
        action: `Copy a library file to ${name}`,
        summary: args.path === undefined ? [] : [args.path],
      }),
      async () => {
        const written = await uploadFile(
          api.conversationId,
          args.libraryId,
          args.path
        );

        return {
          details: written,
          output: text(
            `Copied library file ${args.libraryId} to ${written.path}.`
          ),
        };
      }
    ),
});

const sandboxSave = labTool({
  name: 'sandbox_save',
  description:
    "Save a file from the computer to the user's library and show it in the chat. Use it for files the user should get, such as reports, images, or exports.",
  callers: ['model'],
  parameters: obj({
    name: opt(
      str({
        description:
          'The file name to show. Defaults to the file name in the path.',
        maxLength: 200,
        minLength: 1,
      })
    ),
    path,
  }),
  execute: (args, api, context) =>
    caught(async () => {
      const saved = await once(api, 'saved', context, () =>
        saveFile(api.conversationId, args.path, args.name)
      );

      return {
        details: saved,
        output: text(
          `Saved ${saved.name} (${saved.size} bytes) to the library.`
        ),
      };
    }),
});

function macSection({ ask, folder, name }: Mac) {
  const asks = ask
    ? ' They approve each command and change first, so look around with sandbox_list, sandbox_search, and sandbox_read, which need no approval.'
    : '';

  return `You work directly on the user's own Mac, ${name}, in the folder ${folder}, which is the working directory in every chat. These are their real files and nothing is sandboxed: change only what the task needs, and never delete or overwrite work they did not ask you to touch.${asks} Run zsh commands with sandbox_exec, which run as the user with their own tools and credentials. Read files with sandbox_read, find them with sandbox_list and sandbox_search, change part of a file with sandbox_edit, write new ones with sandbox_write, copy library files in with sandbox_upload, and put a file in their library with sandbox_save. The file tools only reach inside that folder. Before changing a project, read its AGENTS.md or CLAUDE.md if it has one.`;
}

export const sandbox = defineExtension({
  name: 'lab.sandbox',
  sections: [
    section('sandbox', async ({ conversationId, read }, context) => {
      if (!(await computerAvailable(conversationId))) {
        return undefined;
      }

      const settings = await read.snapshot(
        userDocs.computer,
        await requireOwner(conversationId),
        context
      );

      if (settings?.mac) {
        return macSection(settings.mac);
      }

      return `You have a persistent Linux computer for this user. ${networkNotes[settings?.network ?? defaultNetwork]} Run commands on it with sandbox_exec, manage files with sandbox_read, sandbox_write, and sandbox_list, find text or files with sandbox_search, change part of a file with sandbox_edit, copy library files in with sandbox_upload, and give the user files with sandbox_save. After making a chart or document, look at it with sandbox_read before giving it to the user. Each chat starts in its own working directory; installed packages persist. Commands run without the user's credentials.`;
    }),
  ],
  tools: [
    sandboxEdit,
    sandboxExec,
    sandboxList,
    sandboxRead,
    sandboxSave,
    sandboxSearch,
    sandboxUpload,
    sandboxWrite,
  ],
});
