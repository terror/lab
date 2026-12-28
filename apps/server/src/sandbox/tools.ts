import { defineExtension, section } from '@earendil-works/pi-durable';
import {
  int,
  obj,
  opt,
  str,
  defaultNetwork,
  labTool,
  text,
  userDocs,
  templates,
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

      return templates.sandbox({
        cloud: cloud ? { network: settings?.network ?? defaultNetwork } : null,
        mac: mac ?? null,
      });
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
