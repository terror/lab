import { EMAIL_LENGTH } from '@lab/protocol/lengths';
import { Hono } from 'hono';
import { z } from 'zod';

import { requireServerAdmin, requireWorkspaceAdmin } from '../account/auth';
import { requireMember } from '../account/members';
import { idParam, keyParam, validator } from '../http/validator';
import { spendSchema } from '../usage/spend';
import { remove, restore, setLimit, suspend } from './access';
import { eraseNow } from './removal';
import { cancelInvite, invite, listPeople, signInLink } from './service';

const invitation = validator(
  'json',
  z.object({
    email: z
      .string()
      .trim()
      .toLowerCase()
      .max(EMAIL_LENGTH)
      .pipe(z.email('Enter an email address')),
  })
);

const change = validator(
  'json',
  z.object({
    limit: spendSchema.optional(),
    removed: z.boolean().optional(),
    suspended: z.boolean().optional(),
  })
);

const people = new Hono()
  .use(requireMember)
  .use(requireWorkspaceAdmin)
  .get('/', async (c) => c.json(await listPeople()))
  .patch('/:id', requireServerAdmin, keyParam, change, async (c) => {
    const { id } = c.req.valid('param');

    const { limit, removed, suspended } = c.req.valid('json');

    const admin = c.get('user').id;

    if (limit !== undefined) {
      await setLimit(admin, id, limit);
    }

    if (suspended === true) {
      await suspend(admin, id);
    }

    if (suspended === false) {
      await restore(id, { suspendedAt: null });
    }

    if (removed === true) {
      await remove(admin, id);
    }

    if (removed === false) {
      await restore(id, { removedAt: null });
    }

    return c.json(await listPeople());
  })
  .delete('/:id', requireServerAdmin, keyParam, async (c) => {
    await eraseNow(c.req.valid('param').id);

    return c.json(await listPeople());
  })
  .post('/links', requireServerAdmin, invitation, async (c) =>
    c.json({ link: await signInLink(c.req.valid('json').email) })
  )
  .post('/invites', invitation, async (c) => {
    await invite(c.get('user').id, c.req.valid('json').email);

    return c.json(await listPeople(), 201);
  })
  .delete('/invites/:id', idParam, async (c) => {
    await cancelInvite(c.req.valid('param').id);

    return c.json(await listPeople());
  });

export default people;
