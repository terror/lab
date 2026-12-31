import {
  artifactId,
  failure,
  int,
  labTool,
  obj,
  once,
  requestApproval,
  str,
  text,
  waitingTool,
  whenApproved,
} from '@lab/harness';
import {
  SOURCE_ADDRESS_LENGTH,
  SOURCE_NAME_LENGTH,
} from '@lab/protocol/lengths';

import { addSource, removeSource, sourceHost } from '../app-data/sources';
import { chatParameter, withOwnArtifact } from './find-app';

const SAMPLE_LENGTH = 3000;

const DAY_MINUTES = 24 * 60;

const sourceName = str({
  description: 'The short name lab.source reads it by, such as btc.',
  maxLength: SOURCE_NAME_LENGTH,
  minLength: 1,
  pattern: '^[a-z0-9-]+$',
});

function sample(value: string) {
  return value.length > SAMPLE_LENGTH
    ? `${value.slice(0, SAMPLE_LENGTH)}\n\n[Showing the first ${SAMPLE_LENGTH} of ${value.length} characters.]`
    : value;
}

export const sourceAdd = waitingTool({
  name: 'artifact_source_add',
  parameters: obj({
    chat: chatParameter,
    id: artifactId,
    minutes: int({
      description: 'How many minutes to wait before reading it again.',
      maximum: DAY_MINUTES,
      minimum: 1,
    }),
    name: sourceName,
    url: str({
      description:
        'The exact https address, which answers with JSON and needs no key.',
      maxLength: SOURCE_ADDRESS_LENGTH,
      minLength: 1,
    }),
  }),
  execute: ({ chat, id, minutes, name, url }, api, context) =>
    withOwnArtifact(api, context, { chat, id }, async (found) => {
      const { id: conversationId, ownerId, title } = found;

      const host = sourceHost(url);

      if (!host) {
        return failure('Pass a complete https address without spaces.');
      }

      const often = minutes === 1 ? 'every minute' : `every ${minutes} minutes`;

      return whenApproved(
        requestApproval(api, context, {
          action: `Let “${title}” read live data from ${host}`,
          summary: [
            url,
            `Lab reads this exact address ${often} while the app is open. The app can’t change it or send anything to it.`,
          ],
        }),
        'The user declined to let it read this address.',
        async () => {
          try {
            const value = await once(api, 'value', context, () =>
              addSource(
                { artifactId: id, conversationId },
                { minutes, name, ownerId, url }
              )
            );

            return {
              details: { source: { app: title, host, id, minutes, name } },
              output: text(
                `"${title}" (${id}) can read "${name}" with lab.source. The address answered:\n\n${sample(value)}`
              ),
            };
          } catch (error) {
            return failure(
              `Nothing was added: ${error instanceof Error ? error.message : String(error)}.`
            );
          }
        }
      );
    }),
});

export const sourceRemove = labTool({
  name: 'artifact_source_remove',
  callers: ['model', 'tools'],
  parameters: obj({ chat: chatParameter, id: artifactId, name: sourceName }),
  execute: ({ chat, id, name }, api, context) =>
    withOwnArtifact(api, context, { chat, id }, async (found) => {
      const { id: conversationId, title } = found;

      if (!(await removeSource({ artifactId: id, conversationId }, name))) {
        return failure(`"${title}" has no live source called "${name}".`);
      }

      return {
        details: { id, name, title },
        output: text(`"${title}" (${id}) no longer reads "${name}".`),
      };
    }),
});
