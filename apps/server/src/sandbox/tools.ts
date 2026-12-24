import { defineExtension, section } from '@earendil-works/pi-durable';
import {
  int,
  obj,
  opt,
  str,
  type NetworkMode,
  type ToolDetails,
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

import { requireOwner } from '../core/records';
import {
  computerAvailable,
  listFiles,
  readComputerFile,
  runCommand,
  saveFile,
  uploadFile,
  writeFile,
} from './service';

const SANDBOX_OUTPUT_LENGTH = 100_000;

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

const sandboxRead = readTool({
  name: 'sandbox_read',
  description:
    "Read a text file from the user's computer, in pages of characters.",
  parameters: obj({
    offset: opt(
      int({ description: 'Character offset to continue from.', minimum: 0 })
    ),
    path,
  }),
  execute: (args, api) =>
    caught<ToolDetails<'sandbox_read'>>(async () => {
      const file = await readComputerFile(api.conversationId, args.path);

      if (!file) {
        return failure(`No file at ${args.path}.`);
      }

      if (file.kind === 'large') {
        return {
          details: { path: args.path },
          output: text(
            `${args.path} is over ${file.limit} bytes, too large to read. Look at parts of it with sandbox_exec, for example with head or grep.`
          ),
        };
      }

      if (file.kind === 'binary') {
        return {
          details: { path: args.path, size: file.size },
          output: text(
            `${args.path} is a binary file of ${file.size} bytes. Save it to the library with sandbox_save to share it.`
          ),
        };
      }

      const shown = page(file.text, args.offset ?? 0, SANDBOX_OUTPUT_LENGTH, {
        ending: 'file',
        next: (end) => `Call sandbox_read with offset ${end} to continue.`,
      });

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
    }),
});

const sandboxWrite = labTool({
  name: 'sandbox_write',
  description:
    "Write a text file on the user's computer, creating folders as needed and replacing any existing file.",
  parameters: obj({
    content: str({
      description: 'The full file contents.',
      maxLength: 1_000_000,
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
    "List files on the user's computer, two levels deep, with their sizes.",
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
        ? `You have a persistent Linux computer for this user. ${networkNotes[(await read.snapshot(userDocs.computer, await requireOwner(conversationId), context))?.network ?? defaultNetwork]} Run commands on it with sandbox_exec, manage files with sandbox_read, sandbox_write, and sandbox_list, copy library files in with sandbox_upload, and give the user files with sandbox_save. Each chat starts in its own working directory; installed packages persist. Commands run without the user's credentials.`
        : undefined
    ),
  ],
  tools: [
    sandboxExec,
    sandboxList,
    sandboxRead,
    sandboxSave,
    sandboxUpload,
    sandboxWrite,
  ],
});
