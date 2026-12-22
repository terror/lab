import { type Context, fauxAssistantMessage } from '@earendil-works/pi-ai';
import { schema } from '@lab/db';
import { cardExample } from '@lab/harness/cards';
import { expect, test } from 'bun:test';
import { and, eq } from 'drizzle-orm';

import { signIn, signInAdmin } from '../../test/auth';
import { chat } from '../../test/client';
import { script } from '../../test/models';
import { db } from '../core/db';

test('only the admin gets cards, and they are searched as text', async () => {
  const taught: boolean[] = [];

  const reply = ({ messages: [system] }: Context) => {
    taught.push(
      system?.role === 'system' && system.sections?.cards !== undefined
    );

    return fauxAssistantMessage(
      `foo\n\n\`\`\`card\n${cardExample}\n\`\`\`\n\nbar`
    );
  };

  script(reply);

  await chat(await signIn(), { content: 'baz' });

  script(reply);

  const id = await chat(await signInAdmin(), { content: 'baz' });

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
    taught: [false, true],
  });
});
