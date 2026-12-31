import type { EntryRecord } from '@earendil-works/pi-durable';
import { schema } from '@lab/db';

import { db } from '../core/db';
import { chatOf } from '../core/records';
import { chatPayer } from '../transcript/payer';
import { entryPipeline } from '../transcript/pipeline';
import { flushHelperUsage, usageFields } from './helpers';

const table = schema.usageEvent;

function answered(entry: EntryRecord) {
  const message = entry.model?.[0];

  return message?.role === 'assistant' && message.usage.totalTokens > 0;
}

export const usagePipeline = entryPipeline({
  keep: answered,
  name: 'usage',
  rows: async (entries) => {
    const rows = await Promise.all(
      entries.map(async (entry) => {
        const message = entry.model?.[0];

        const chat = await chatOf(entry.conversationId);

        const payer = chat && (await chatPayer(chat, entry.id));

        return message?.role === 'assistant' && payer
          ? [
              {
                ...usageFields(message),
                conversationId: chat.id,
                entryId: entry.id,
                ownerId: payer.userId,
                workspaceId: payer.workspaceId,
              },
            ]
          : [];
      })
    );

    return rows.flat();
  },
  store: (rows) => db.insert(table).values(rows).onConflictDoNothing(),
  subagents: true,
});

export async function flushUsage() {
  await Promise.all([usagePipeline.flush(), flushHelperUsage()]);
}
