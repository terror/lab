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
  type NetworkMode,
  type ToolDetails,
  applyEdits,
  caught,
  defaultNetwork,
  failure,
  labTool,
  readTool,
  once,
  page,
  text,
  userDocs,
} from '@lab/harness';

import { assertNever } from '../assert';
import { requireOwner } from '../core/records';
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

const path = str({
  description:
    "A path on the computer, relative to this chat's working directory unless it starts with /.",
  maxLength: 1_000,
  minLength: 1,
});

const sandboxExec = labTool({
  name: 'sandbox_exec',
  description:
    "Run a shell command on the user's persistent Linux computer. Each chat has its own working directory, and installed packages and files persist between chats. Returns the exit code and the command's output.",
  callers: ['model'],
  parameters: obj({
    command: str({
      description: 'The bash command to run.',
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
    caught(async () => {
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
    }),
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

const sandboxEdit = labTool({
  name: 'sandbox_edit',
  description:
    "Change part of a text file on the user's computer with small edits, each replacing text that appears exactly once unless it sets all. If any edit doesn't match, nothing is written.",
  callers: ['model', 'tools'],
  executionMode: 'sequential',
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
  execute: (args, api) =>
    caught<ToolDetails<'sandbox_edit'>>(async () => {
      const file = await readComputerFile(api.conversationId, args.path);

      if (!file) {
        return failure(missing(args.path));
      }

      if (file.kind !== 'text') {
        return failure(unreadable(args.path, file));
      }

      const edited = applyEdits(file.text, args.edits, MAX_READ_BYTES);

      if ('error' in edited) {
        return failure(edited.error);
      }

      const written = await writeFile(
        api.conversationId,
        args.path,
        `${file.mark}${edited.content}`
      );

      return {
        details: written,
        output: text(`Edited ${written.path}, now ${written.size} bytes.`),
      };
    }),
});

const sandboxWrite = labTool({
  name: 'sandbox_write',
  description:
    "Write a text file on the user's computer, creating folders as needed and replacing any existing file. Use sandbox_edit to change part of a file.",
  callers: ['model', 'tools'],
  parameters: obj({
    content: str({
      description: 'The full file contents.',
      maxLength: WRITE_LENGTH,
    }),
    path,
  }),
  execute: (args, api) =>
    caught(async () => {
      const written = await writeFile(
        api.conversationId,
        args.path,
        args.content
      );

      return {
        details: written,
        output: text(`Wrote ${written.size} bytes to ${written.path}.`),
      };
    }),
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
      const listing = await listFiles(api.conversationId, args.path ?? '.');

      return {
        details: { path: args.path ?? '.' },
        output: text(listing || 'No files.'),
      };
    }),
});

const sandboxUpload = labTool({
  name: 'sandbox_upload',
  description:
    "Copy a file from the user's library onto the computer. Find library ids with library_search.",
  callers: ['model', 'tools'],
  parameters: obj({
    libraryId: int({ description: 'The library file id.', minimum: 1 }),
    path: opt(path),
  }),
  execute: (args, api) =>
    caught(async () => {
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
    }),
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

export const sandbox = defineExtension({
  name: 'lab.sandbox',
  sections: [
    section('sandbox', async ({ conversationId, read }, context) =>
      (await computerAvailable(conversationId))
        ? `You have a persistent Linux computer for this user. ${networkNotes[(await read.snapshot(userDocs.computer, await requireOwner(conversationId), context))?.network ?? defaultNetwork]} Run commands on it with sandbox_exec, manage files with sandbox_read, sandbox_write, and sandbox_list, change part of a file with sandbox_edit, copy library files in with sandbox_upload, and give the user files with sandbox_save. After making a chart or document, look at it with sandbox_read before giving it to the user. Each chat starts in its own working directory; installed packages persist. Commands run without the user's credentials.`
        : undefined
    ),
  ],
  tools: [
    sandboxEdit,
    sandboxExec,
    sandboxList,
    sandboxRead,
    sandboxSave,
    sandboxUpload,
    sandboxWrite,
  ],
});
