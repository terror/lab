import type { Commands } from './command';
import { date, dollars, table } from './format';
import { type Lab, call, server } from './lab';

async function everyone(lab: Lab) {
  const api = await lab.api();

  return call(api.people.$get());
}

type Everyone = Awaited<ReturnType<typeof everyone>>;

async function find<Kind extends keyof Everyone>(
  lab: Lab,
  email: string,
  ...kinds: Kind[]
) {
  const list = await everyone(lab);

  const found = kinds
    .flatMap((kind): Everyone[Kind][number][] => list[kind])
    .find((person) => person.email.toLowerCase() === email.toLowerCase());

  if (!found) {
    throw new Error(
      `${email} isn’t in that list. Run \`./lab people\` to see who is.`
    );
  }

  return found;
}

async function change(
  lab: Lab,
  id: string,
  json: { limit?: number; removed?: boolean; suspended?: boolean }
) {
  const api = await lab.api();

  await call(api.people[':id'].$patch({ json, param: { id } }));
}

const ONLY_HERE =
  'This link opens only on the computer Lab runs on. To let others in, give Lab an address first, then make a new link: https://github.com/terror/lab/blob/master/docs/running/address.md';

async function linkFor(lab: Lab, email: string) {
  const { env, passwordLink } = await server();

  if (email.toLowerCase() === env.LAB_ADMIN_EMAIL.toLowerCase()) {
    return passwordLink(email);
  }

  const api = await lab.api();

  const { link } = await call(api.people.links.$post({ json: { email } }));

  return ['localhost', '127.0.0.1'].includes(new URL(env.LAB_ORIGIN).hostname)
    ? `${link}\n\n${ONLY_HERE}`
    : link;
}

function limitText(limit: number | null) {
  return limit === null ? 'None' : dollars(limit);
}

export const people = {
  people: {
    run: async ({ lab }) => {
      const { invites, people: members, removed } = await everyone(lab);

      return table(
        ['Email', 'Name', 'Access', 'This month', 'Limit'],
        [
          ...members.map(({ admin, email, limit, name, spent, suspended }) => {
            const active = admin ? 'Admin' : 'Active';

            return [
              email,
              name,
              suspended ? 'Suspended' : active,
              dollars(spent),
              limitText(limit),
            ];
          }),
          ...invites.map(({ email }) => [email, '', 'Invited', '', '']),
          ...removed.map(({ deletesAt, email, name }) => [
            email,
            name,
            `Removed, deleted on ${date(deletesAt)}`,
            '',
            '',
          ]),
        ],
        'Nobody uses Lab yet'
      );
    },
    summary: 'See who uses Lab',
  },
  'people invite EMAIL': {
    run: async ({ args: [email = ''], lab }) => {
      const api = await lab.api();

      await call(api.people.invites.$post({ json: { email } }));

      const { passwordsOn } = await server();

      return passwordsOn()
        ? `Invited ${email}. Send them this link, which works for 7 days:\n${await linkFor(lab, email)}`
        : `Invited ${email}. They can now sign in with Google.`;
    },
    summary: 'Invite someone',
  },
  'people link [EMAIL]': {
    run: async ({ args: [email], lab }) => {
      const { env, passwordsOn } = await server();

      if (!passwordsOn()) {
        throw new Error(
          'People sign in to this Lab with Google, not a password'
        );
      }

      const link = await linkFor(lab, email ?? env.LAB_ADMIN_EMAIL);

      return `Open this link to choose a password. It works for 7 days:\n${link}`;
    },
    summary: 'Get a link to set a password, yours if you leave out the email',
  },
  'people limit EMAIL AMOUNT': {
    run: async ({ args: [email = '', amount = ''], lab }) => {
      const { id } = await find(lab, email, 'people');

      const limit = Number(amount);

      if (Number.isNaN(limit)) {
        throw new Error('Enter an amount in dollars, such as 20');
      }

      await change(lab, id, { limit });

      return `${email} can spend ${dollars(limit)} a month`;
    },
    summary: 'Set how many dollars someone can spend a month',
  },
  'people suspend EMAIL': {
    run: async ({ args: [email = ''], lab }) => {
      const { id } = await find(lab, email, 'people');

      await change(lab, id, { suspended: true });

      return `Suspended ${email}`;
    },
    summary: 'Pause someone’s access',
  },
  'people remove EMAIL': {
    run: async ({ args: [email = ''], lab }) => {
      const found = await find(lab, email, 'people', 'invites');

      if (typeof found.id === 'number') {
        const api = await lab.api();

        await call(
          api.people.invites[':id'].$delete({ param: { id: String(found.id) } })
        );

        return `Canceled the invite for ${email}`;
      }

      await change(lab, found.id, { removed: true });

      const { deletesAt } = await find(lab, email, 'removed');

      return `Removed ${email}. Their chats are deleted on ${date(deletesAt)}.`;
    },
    summary: 'Remove someone, or cancel their invite',
  },
  'people restore EMAIL': {
    run: async ({ args: [email = ''], lab }) => {
      const { id } = await find(lab, email, 'people', 'removed');

      await change(lab, id, { removed: false, suspended: false });

      return `${email} can use Lab again`;
    },
    summary: 'Give someone their access back',
  },
} satisfies Commands;
