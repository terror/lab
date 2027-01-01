import { EMAIL_LENGTH } from '@lab/protocol/lengths';
import { Hono } from 'hono';
import { z } from 'zod';

import { requireAdmin, requireUser } from '../account/auth';
import { commands } from '../http/command';
import { table } from '../http/table';
import { idParam, validator } from '../http/validator';
import { dollars, spendSchema } from '../usage/spend';
import { remove, restore, setLimit, suspend } from './access';
import { eraseNow } from './removal';
import {
  cancelInvite,
  cancelInviteFor,
  invite,
  listPeople,
  personId,
  signInLink,
} from './service';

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

const personParam = validator(
  'param',
  z.object({ id: z.string().min(1).describe('Their email, from `lab people`') })
);

const change = validator(
  'json',
  z.object({
    limit: spendSchema.optional().describe('Dollars they can spend a month'),
    removed: z.boolean().optional(),
    suspended: z.boolean().optional(),
  })
);

const listed = z.object({
  invites: z.array(
    z.object({ createdAt: z.string(), email: z.string(), id: z.number() })
  ),
  people: z.array(
    z.object({
      admin: z.boolean(),
      email: z.string(),
      id: z.string(),
      image: z.string().nullable(),
      limit: z.number().nullable(),
      name: z.string(),
      spent: z.number(),
      suspended: z.boolean(),
    })
  ),
  removed: z.array(
    z.object({
      deletesAt: z.string(),
      email: z.string(),
      id: z.string(),
      image: z.string().nullable(),
      name: z.string(),
    })
  ),
});

function access({ admin, suspended }: { admin: boolean; suspended: boolean }) {
  if (suspended) {
    return 'Suspended';
  }

  return admin ? 'Admin' : 'Active';
}

function isPerson({ email }: { email: string }, id: string | undefined) {
  return email.toLowerCase() === id?.toLowerCase();
}

const day = new Intl.DateTimeFormat('en-US', { dateStyle: 'medium' });

const peopleList = commands('See who uses Lab', listed, {
  about: 'See who uses Lab',
  name: 'person_list',
  show: ({ invites, people: members, removed }) =>
    table(
      ['Email', 'Name', 'Access', 'This month', 'Limit'],
      [
        ...members.map((person) => [
          person.email,
          person.name,
          access(person),
          dollars(person.spent),
          person.limit === null ? 'None' : dollars(person.limit),
        ]),
        ...invites.map(({ email }) => [email, '', 'Invited']),
        ...removed.map(({ deletesAt, email, name }) => [
          email,
          name,
          `Removed, deleted on ${day.format(new Date(deletesAt))}`,
        ]),
      ],
      'Nobody uses Lab yet'
    ),
});

const takes = { id: 'email' };

const personChange = commands(
  'Change what someone can do',
  listed,
  {
    about: 'Set how many dollars someone can spend a month',
    name: 'person_limit',
    show: ({ people: members }, { id }) => {
      const limit = members.find((person) => isPerson(person, id))?.limit;

      return `${id} can spend ${dollars(limit ?? 0)} a month`;
    },
    takes: { ...takes, limit: 'amount' },
  },
  {
    about: 'Remove someone, or cancel their invite',
    asks: 'They lose access now. Their chats are deleted later, unless you restore them.',
    name: 'person_remove',
    set: { removed: true },
    show: ({ removed }, { id }) => {
      const person = removed.find((candidate) => isPerson(candidate, id));

      return person
        ? `Removed ${id}. Their chats are deleted on ${day.format(new Date(person.deletesAt))}.`
        : `Canceled the invite for ${id}`;
    },
    takes,
  },
  {
    about: 'Give someone their access back',
    name: 'person_restore',
    set: { removed: false, suspended: false },
    show: (_, { id }) => `${id} can use Lab again`,
    takes,
  },
  {
    about: 'Pause someone’s access',
    name: 'person_suspend',
    set: { suspended: true },
    show: (_, { id }) => `Suspended ${id}`,
    takes,
  }
);

const personErasure = commands('Delete someone who was removed', listed, {
  about: 'Delete someone you removed now, with all their chats',
  asks: 'This can’t be undone.',
  name: 'person_purge',
  show: (_, { id }) => `Deleted ${id} and everything they had`,
  takes,
});

const people = new Hono()
  .use(requireUser)
  .use(requireAdmin)
  .get('/', peopleList, async (c) => c.json(await listPeople()))
  .patch('/:id', personChange, personParam, change, async (c) => {
    const { id: person } = c.req.valid('param');

    const { limit, removed, suspended } = c.req.valid('json');

    if (removed === true && (await cancelInviteFor(person))) {
      return c.json(await listPeople());
    }

    const id = await personId(person, { removed: removed === false });

    if (limit !== undefined) {
      await setLimit(id, limit);
    }

    if (suspended === true) {
      await suspend(id);
    }

    if (suspended === false) {
      await restore(id, { suspendedAt: null });
    }

    if (removed === true) {
      await remove(id);
    }

    if (removed === false) {
      await restore(id, { removedAt: null });
    }

    return c.json(await listPeople());
  })
  .delete('/:id', personErasure, personParam, async (c) => {
    await eraseNow(await personId(c.req.valid('param').id, { removed: true }));

    return c.json(await listPeople());
  })
  .post('/links', invitation, async (c) =>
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
