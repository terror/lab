import {
  arr,
  obj,
  oneOf,
  opt,
  str,
  caught,
  failure,
  once,
  requestApproval,
  text,
  waitingTool,
  whenApproved,
} from '@lab/harness';
import {
  type ComputerPlace,
  type ToolDetails,
  computerPlaces,
} from '@lab/protocol/details';
import { posix } from 'node:path';

import { requireChat } from '../core/records';
import { report } from '../core/report';
import { workspaceOf } from '../core/workspaces';
import { requireProvider } from './active-provider';
import {
  type Computer,
  type Where,
  computerFor,
  requireMac,
  resolvePath,
} from './chat-computer';
import { MAX_SAVE_BYTES, missing, readFile } from './files';
import { reachMac } from './mac';
import { path } from './parameters';
import { placeOf, setChatPlace } from './place';

const names: Record<ComputerPlace, { shown: string; told: string }> = {
  cloud: { shown: 'Lab’s computer', told: "Lab's computer" },
  mac: { shown: 'your Mac', told: "the user's Mac" },
};

function other(place: ComputerPlace): ComputerPlace {
  return place === 'mac' ? 'cloud' : 'mac';
}

function carriedPath(source: string) {
  const relative = posix.normalize(source);

  return /^(\/|~|\.\.)/.test(relative) ? posix.basename(relative) : relative;
}

async function copyFile(
  from: Computer,
  to: Computer,
  source: string,
  signal: AbortSignal | undefined
) {
  const content = await readFile(from, source, MAX_SAVE_BYTES);

  if (!content) {
    throw new Error(missing(source));
  }

  if (content.byteLength > MAX_SAVE_BYTES) {
    throw new Error(
      `${source} is over ${MAX_SAVE_BYTES} bytes, too large to copy.`
    );
  }

  const target = resolvePath(to, carriedPath(source));

  const existing = await to.provider.read(to, target, content.byteLength + 1);

  if (existing) {
    return Buffer.from(existing).equals(content);
  }

  signal?.throwIfAborted();

  await to.provider.write(to, target, content);

  return true;
}

async function copyFiles(from: Where, to: Where, files: readonly string[]) {
  if (files.length === 0) {
    return [];
  }

  const [source, target] = await Promise.all([
    computerFor(from),
    computerFor(to),
  ]);

  const kept: string[] = [];

  for (const file of files) {
    if (!(await copyFile(source, target, file, to.change?.signal))) {
      kept.push(file);
    }
  }

  return kept;
}

export const computerMove = waitingTool({
  name: 'computer_move',
  executionMode: 'sequential',
  parameters: obj({
    files: opt(
      arr(path, {
        description: 'Files to copy from the other computer, by path there.',
        maxItems: 20,
      })
    ),
    reason: str({
      description: 'Why, in one short sentence the user sees.',
      maxLength: 200,
      minLength: 1,
    }),
    to: oneOf(computerPlaces, {
      description: "cloud for Lab's computer, or mac for the user's own Mac.",
    }),
  }),
  execute: ({ files = [], reason, to }, api, context) =>
    caught(async () => {
      const { conversationId } = api;

      const { id, ownerId } = await requireChat(conversationId);

      if (id !== conversationId) {
        return failure(
          'Only the main chat can move. Say in your answer that this needs the other computer.'
        );
      }

      const from = await once(api, 'from', context, () => placeOf(id));

      if (from.scheduled) {
        return failure(
          'A scheduled task stays on the computer it is set to. The user can ask for that to change.'
        );
      }

      const moving = from.place !== to;

      if (!moving && files.length === 0) {
        return failure(`This chat already works on ${names[to].told}.`);
      }

      if (to === 'cloud' || files.length > 0) {
        await requireProvider(await workspaceOf(id), ownerId);
      }

      const mac =
        to === 'mac' || files.length > 0
          ? await requireMac(await workspaceOf(id), ownerId)
          : undefined;

      if (mac) {
        await reachMac(ownerId, mac, context.abortSignal);
      }

      return whenApproved<ToolDetails<'computer_move'>>(
        requestApproval(api, context, {
          action: moving
            ? `Move this chat to ${names[to].shown}`
            : `Copy files to ${names[to].shown}`,
          summary: [
            reason,
            ...(mac && to === 'mac'
              ? [`Works in ${mac.folder} on ${mac.name}`]
              : []),
            ...(files.length > 0 ? [`Copies ${files.join(', ')}`] : []),
          ],
        }),
        'The user declined, so this chat stays where it is.',
        async (approval) => {
          const kept = await once(api, 'moved', context, async () => {
            const skipped = await copyFiles(
              {
                change: { signal: context.abortSignal },
                conversationId,
                place: other(to),
              },
              {
                change: {
                  onAsking: (asking) => {
                    void api
                      .details({ approval, asking, computer: to }, context)
                      .catch(report);
                  },
                  signal: context.abortSignal,
                },
                conversationId,
                place: to,
              },
              files
            );

            context.abortSignal?.throwIfAborted();

            if (moving) {
              await setChatPlace(id, to);
            }

            return skipped;
          });

          const copied = files.filter((file) => !kept.includes(file));

          const told = [
            moving
              ? `This chat now works on ${names[to].told}.`
              : `This chat still works on ${names[to].told}.`,
            ...(copied.length > 0
              ? [
                  `Copied to the working directory: ${copied.map(carriedPath).join(', ')}.`,
                ]
              : []),
            ...(kept.length > 0
              ? [
                  `Not copied, because a different file is already there: ${kept.map(carriedPath).join(', ')}.`,
                ]
              : []),
          ];

          return {
            details: { computer: to, files: copied, moved: moving },
            output: text(told.join(' ')),
          };
        }
      );
    }),
});
