import { Hono } from 'hono';
import { HTTPException } from 'hono/http-exception';
import { z } from 'zod';

import { requireAdmin, requireUser } from '../account/auth';
import { found } from '../http/found';
import { idParam, keyParam, validator } from '../http/validator';
import { EMAIL_LENGTH } from '../lengths';
import { spendSchema } from '../usage/spend';
import { restore, setLimit, suspend } from './access';
import { sendInvite } from './email';
import { cancelInvite, invite, invitedEmail, listPeople } from './service';

const invitation = validator(
  'json',
  z.object({
    email: z
      .string()
      .trim()
      .toLowerCase()
      .max(EMAIL_LENGTH)
      .pipe(z.email('Enter an email address')),
    send: z.boolean().default(true),
  })
);

const change = validator(
  'json',
  z.object({
    limit: spendSchema.optional(),
    suspended: z.boolean().optional(),
  })
);

const people = new Hono()
  .use(requireUser)
  .use(requireAdmin)
  .get('/', async (c) => c.json(await listPeople()))
  .patch('/:id', keyParam, change, async (c) => {
    const { id } = c.req.valid('param');

    const { limit, suspended } = c.req.valid('json');

    const admin = c.get('user').id;

    if (limit !== undefined) {
      await setLimit(admin, id, limit);
    }

    if (suspended === true) {
      await suspend(admin, id);
    }

    if (suspended === false) {
      await restore(id);
    }

    return c.json(await listPeople());
  })
  .post('/invites', invitation, async (c) => {
    const { id, name } = c.get('user');

    const { email, send } = c.req.valid('json');

    await invite(id, email);

    const emailed = send && (await sendInvite(name, email));

    return c.json({ ...(await listPeople()), emailed }, 201);
  })
  .post('/invites/:id/email', idParam, async (c) => {
    const email = found(
      await invitedEmail(c.req.valid('param').id),
      'Invite not found'
    );

    if (!(await sendInvite(c.get('user').name, email))) {
      throw new HTTPException(502, { message: 'Couldn’t send the email' });
    }

    return c.body(null, 204);
  })
  .delete('/invites/:id', idParam, async (c) => {
    await cancelInvite(c.req.valid('param').id);

    return c.json(await listPeople());
  });

export default people;
