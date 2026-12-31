import { userDocs } from '@lab/harness';
import { defaultPreferences } from '@lab/protocol/preferences';
import { HINT_LIMIT, preferencesSchema } from '@lab/protocol/schemas';
import { Hono } from 'hono';
import { z } from 'zod';

import { requireUser } from '../account/auth';
import { changeUserDoc, readUserDoc } from '../core/user-docs';
import { validator } from '../http/validator';

const change = validator(
  'json',
  preferencesSchema
    .omit({ hints: true })
    .extend({ welcome: z.literal('seen') })
    .partial()
    .refine(
      (value) => Object.values(value).some((field) => field !== undefined),
      'Nothing to change'
    )
);

const hint = validator('json', z.object({ id: z.string().min(1).max(64) }));

async function current(ownerId: string) {
  return preferencesSchema.parse({
    ...defaultPreferences,
    ...(await readUserDoc(userDocs.preferences, ownerId)),
  });
}

const preferences = new Hono()
  .use(requireUser)
  .get('/', async (c) =>
    c.json({ preferences: await current(c.get('user').id) })
  )
  .patch('/', change, async (c) => {
    await changeUserDoc(userDocs.preferences, c.get('user').id, (doc) => {
      Object.assign(doc, c.req.valid('json'));
    });

    return c.json({ preferences: await current(c.get('user').id) });
  })
  .post('/hints', hint, async (c) => {
    const { id } = c.req.valid('json');

    const fresh = await changeUserDoc(
      userDocs.preferences,
      c.get('user').id,
      (doc) => {
        const seen = doc.hints ?? [];

        if (seen.includes(id) || seen.length >= HINT_LIMIT) {
          return false;
        }

        doc.hints = [...seen, id];

        return true;
      }
    );

    return c.json({ fresh, preferences: await current(c.get('user').id) });
  });

export default preferences;
