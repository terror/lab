import { fauxAssistantMessage } from '@earendil-works/pi-ai';
import { schema } from '@lab/db';
import { templates } from '@lab/harness';
import { cardExample } from '@lab/protocol/cards';
import { expect, test } from 'bun:test';
import { and, eq } from 'drizzle-orm';

import { signIn } from '../../test/auth';
import { chat } from '../../test/client';
import { script } from '../../test/models';
import { db } from '../core/db';

test('Lab can answer with cards, which are searched as text', async () => {
  const taught: unknown[] = [];

  script(({ messages: [system] }) => {
    taught.push(system?.role === 'system' && system.sections?.cards);

    return fauxAssistantMessage(
      `foo\n\n\`\`\`card\n${cardExample}\n\`\`\`\n\nbar`
    );
  });

  const id = await chat(await signIn(), { content: 'baz' });

  const [stored] = await db
    .select({ text: schema.messageText.text })
    .from(schema.messageText)
    .where(
      and(
        eq(schema.messageText.conversationId, id),
        eq(schema.messageText.role, 'assistant')
      )
    );

  expect({ stored, taught }).toEqual({
    stored: {
      text: `foo

Spent · $2,418 · $96 less than October
Per day · $80.60
Where it went
Home · $1,120
Groceries · $604
Compare with last year

bar`,
    },
    taught: [`<cards>\n${templates.cards}\n</cards>`],
  });
});
