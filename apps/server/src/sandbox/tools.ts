import { defineExtension, section } from '@earendil-works/pi-durable';
import {
  int,
  obj,
  opt,
  str,
  type Mac,
  type NetworkMode,
  defaultNetwork,
  labTool,
  text,
  userDocs,
} from '@lab/harness';
import type { ToolDetails } from '@lab/protocol/details';

import { requireOwner } from '../core/records';
import { changing } from './approval';
import { sandboxEdit, sandboxWrite } from './change-tools';
import { computersOf } from './chat-computer';
import { runCommand } from './commands';
import { sandboxList, sandboxSearch } from './find-tools';
import { sandboxSave, sandboxUpload } from './library-tools';
import { at, computer } from './parameters';
import { sandboxRead } from './read-tool';

const networkNotes: Record<NetworkMode, string> = {
  full: 'It has full internet access.',
  none: 'It has no internet access.',
  registries:
    'Its internet access is limited to package registries such as PyPI, npm, GitHub, and crates.io.',
};

const DEFAULT_TIMEOUT_SECONDS = 120;

const KILLED_CODES = new Set([124, 137]);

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
    computer,
    timeout: opt(
      int({
        description: `Seconds before the command is killed. Defaults to ${DEFAULT_TIMEOUT_SECONDS}.`,
        maximum: 1_800,
        minimum: 1,
      })
    ),
  }),
  execute: (
    { command, computer: place, timeout = DEFAULT_TIMEOUT_SECONDS },
    api,
    context
  ) =>
    changing<ToolDetails<'sandbox_exec'>>(
      api,
      context,
      { computer: place },
      ({ name }) => ({
        action: `Run a command on ${name}`,
        summary: [command],
      }),
      async () => {
        const run = await runCommand(at(api, { computer: place }), {
          command,
          onOutput: (chunk) => api.output(chunk),
          signal: context.abortSignal,
          timeoutMs: timeout * 1_000,
        });

        const killed =
          KILLED_CODES.has(run.exitCode) && run.durationMs >= timeout * 1_000;

        const header = killed
          ? `Exit code ${run.exitCode}, killed after its ${timeout} second timeout`
          : `Exit code ${run.exitCode}`;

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

const toolNotes =
  'Run commands with sandbox_exec, read files with sandbox_read, find them with sandbox_list and sandbox_search, change part of a file with sandbox_edit, write new ones with sandbox_write, copy library files in with sandbox_upload, and give the user files with sandbox_save.';

function cloudNotes(network: NetworkMode) {
  return `You have a persistent Linux computer in the cloud for this user. ${networkNotes[network]} After making a chart or document, look at it with sandbox_read before giving it to the user. Each chat starts in its own working directory; installed packages persist. Commands run without the user's credentials.`;
}

function macNotes({ ask, folder, name }: Mac) {
  const asks = ask
    ? ' They approve each command and change first, so look around with sandbox_list, sandbox_search, and sandbox_read, which need no approval.'
    : '';

  return `You can work directly on the user's own Mac, ${name}, in the folder ${folder}, which is the working directory there in every chat. These are their real files and nothing is sandboxed: change only what the task needs, and never delete or overwrite work they did not ask you to touch.${asks} Commands run in zsh as the user, with their own tools and credentials. The file tools only reach inside that folder. Before changing a project, read its AGENTS.md or CLAUDE.md if it has one.`;
}

const bothNotes =
  "The user has both computers, so set computer to cloud or mac on every one of these tools. Use mac for the user's own files and projects, and for anything that needs their accounts, where tools such as gh may already be signed in: try those before reading a site's pages. Use cloud for everything else, such as analysis, charts, documents, and code you don't trust. Their files are separate: to move one across, save it with sandbox_save on one and copy it in with sandbox_upload on the other.";

export const sandbox = defineExtension({
  name: 'lab.sandbox',
  sections: [
    section('sandbox', async ({ conversationId, read }, context) => {
      const ownerId = await requireOwner(conversationId);

      const { cloud, mac } = await computersOf(ownerId);

      if (!cloud && !mac) {
        return undefined;
      }

      const settings = await read.snapshot(userDocs.computer, ownerId, context);

      return [
        ...(cloud ? [cloudNotes(settings?.network ?? defaultNetwork)] : []),
        ...(mac ? [macNotes(mac)] : []),
        toolNotes,
        ...(cloud && mac ? [bothNotes] : []),
      ].join('\n\n');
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
