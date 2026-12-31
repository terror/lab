import { defineExtension, section } from '@earendil-works/pi-durable';
import {
  int,
  obj,
  opt,
  str,
  arr,
  caught,
  networkOf,
  once,
  requestApproval,
  waitingTool,
  whenApproved,
  text,
  userDocs,
  templates,
} from '@lab/harness';
import type { Approval, ToolDetails } from '@lab/protocol/details';

import { requireChat } from '../core/records';
import { workspaceOf } from '../core/workspaces';
import { sandboxEdit, sandboxWrite } from './change-tools';
import { changing } from './changing';
import { computersOf } from './chat-computer';
import { runCommand } from './commands';
import { sandboxList, sandboxSearch } from './find-tools';
import { sandboxSave, sandboxUpload } from './library-tools';
import { macConnected } from './mac';
import { computerMove } from './move-tool';
import { placeOf } from './place';
import type { RunningCommand } from './provider';
import { sandboxRead } from './read-tool';
import { sitesToApprove } from './sites';

const DEFAULT_TIMEOUT_SECONDS = 120;

const KILLED_CODES = new Set([124, 137]);

const MAX_SITES = 5;

const list = new Intl.ListFormat('en');

const sandboxExec = waitingTool({
  name: 'sandbox_exec',
  parameters: obj({
    command: str({
      description: 'The shell command to run.',
      maxLength: 10_000,
      minLength: 1,
    }),
    sites: opt(
      arr(str({ maxLength: 253, minLength: 1 }), {
        description:
          "Names of the sites this command has to reach on Lab's computer, such as api.example.com, when package downloads are not enough. The user approves them first.",
        maxItems: MAX_SITES,
      })
    ),
    timeout: opt(
      int({
        description: `Seconds before the command is killed. Defaults to ${DEFAULT_TIMEOUT_SECONDS}.`,
        maximum: 1_800,
        minimum: 1,
      })
    ),
  }),
  execute: (
    { command, sites = [], timeout = DEFAULT_TIMEOUT_SECONDS },
    api,
    context
  ) =>
    caught<ToolDetails<'sandbox_exec'> & { approval?: Approval }>(async () => {
      const approving = await once(api, 'sites', context, () =>
        sitesToApprove(api, context, sites)
      );

      const asked =
        approving.length > 0
          ? requestApproval(api, context, {
              action: `Run a command that can reach ${list.format(approving)}`,
              summary: [command],
            })
          : Promise.resolve(undefined);

      return whenApproved(
        asked,
        'The user declined to run this command.',
        async (approval) => {
          const running = await api.memo<RunningCommand>('command', context);

          return changing<ToolDetails<'sandbox_exec'>>(
            api,
            context,
            async (where) => {
              const run = await runCommand(where, {
                command,
                onOutput: (chunk) => api.output(chunk),
                onStart: (started) => api.memo('command', started, context),
                running,
                signal: context.abortSignal,
                sites: approving,
                timeoutMs: timeout * 1_000,
              });

              const killed =
                KILLED_CODES.has(run.exitCode) &&
                run.durationMs >= timeout * 1_000;

              const header = killed
                ? `Exit code ${run.exitCode}, killed after its ${timeout} second timeout`
                : `Exit code ${run.exitCode}`;

              return {
                details: {
                  durationMs: run.durationMs,
                  exitCode: run.exitCode,
                },
                isError: run.exitCode !== 0,
                output: text(
                  run.output ? `${header}\n\n${run.output}` : header
                ),
              };
            },
            { approval, resuming: running !== undefined }
          );
        }
      );
    }),
});

export const sandbox = defineExtension({
  name: 'lab.sandbox',
  sections: [
    section('sandbox', async ({ conversationId, read }, context) => {
      const { id, ownerId } = await requireChat(conversationId);

      const computers = await computersOf(await workspaceOf(id), ownerId);

      if (!computers.cloud && !computers.mac) {
        return undefined;
      }

      const settings = await read.snapshot(userDocs.computer, ownerId, context);

      const { local } = computers;

      const cloud = { network: networkOf(settings?.network) };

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
          local,
          mac,
          other: movable && computers.cloud ? { mac: null } : null,
        });
      }

      return templates.sandbox({
        cloud: computers.cloud ? cloud : null,
        local,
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
