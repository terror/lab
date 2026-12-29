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
  descriptions,
} from '@lab/harness';
import type { ToolDetails } from '@lab/protocol/details';

import { requireChat } from '../core/records';
import { sandboxEdit, sandboxWrite } from './change-tools';
import { changing } from './changing';
import { computersOf } from './chat-computer';
import { runCommand } from './commands';
import { sandboxList, sandboxSearch } from './find-tools';
import { sandboxSave, sandboxUpload } from './library-tools';
import { macConnected } from './mac';
import { computerMove } from './move-tool';
import { placeOf } from './place';
import { sandboxRead } from './read-tool';

const DEFAULT_TIMEOUT_SECONDS = 120;

const KILLED_CODES = new Set([124, 137]);

const sandboxExec = labTool({
  name: 'sandbox_exec',
  description: descriptions.sandboxExec,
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
  execute: ({ command, timeout = DEFAULT_TIMEOUT_SECONDS }, api, context) =>
    changing<ToolDetails<'sandbox_exec'>>(api, context, async (where) => {
      const run = await runCommand(where, {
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
    }),
});

export const sandbox = defineExtension({
  name: 'lab.sandbox',
  sections: [
    section('sandbox', async ({ conversationId, read }, context) => {
      const { id, ownerId } = await requireChat(conversationId);

      const computers = await computersOf(ownerId);

      if (!computers.cloud && !computers.mac) {
        return undefined;
      }

      const settings = await read.snapshot(userDocs.computer, ownerId, context);

      const cloud = { network: settings?.network ?? defaultNetwork };

      const mac = computers.mac
        ? {
            ...computers.mac,
            connected: macConnected(ownerId, computers.mac),
          }
        : null;

      const { place, scheduled } = await placeOf(conversationId);

      const movable = !scheduled && id === conversationId;

      if (place === 'mac') {
        return templates.sandbox({
          cloud: null,
          mac,
          other: movable && computers.cloud ? { mac: null } : null,
        });
      }

      return templates.sandbox({
        cloud: computers.cloud ? cloud : null,
        mac: null,
        other: movable && mac ? { mac } : null,
      });
    }),
  ],
  tools: [
    computerMove,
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
