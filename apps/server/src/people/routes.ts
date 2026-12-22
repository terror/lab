import { Hono } from 'hono';
import { z } from 'zod';

import { requireAdmin, requireUser } from '../account/auth';
import { idParam, validator } from '../http/validator';
import { EMAIL_LENGTH } from '../lengths';
import { cancelInvite, invite, listPeople } from './service';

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

const people = new Hono()
  .use(requireUser)
  .use(requireAdmin)
  .get('/', async (c) => c.json(await listPeople()))
  .post('/invites', invitation, async (c) => {
    await invite(c.get('user').id, c.req.valid('json').email);

    return c.json(await listPeople(), 201);
  })
  .delete('/invites/:id', idParam, async (c) => {
    await cancelInvite(c.req.valid('param').id);

    return c.json(await listPeople());
  });

export default people;
