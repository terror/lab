import { schema } from '@lab/db';
import { expect, onTestFinished, spyOn, test } from 'bun:test';
import { eq } from 'drizzle-orm';
import { createCipheriv, randomBytes } from 'node:crypto';

import { anotherWorkspace } from '../../test/client';
import { withoutOldKeys } from '../../test/old-keys';
import { env } from '../env';
import {
  credentials,
  deriveKey,
  keyring,
  resealSecrets,
  seal,
  sealSecret,
  unsealWith,
} from './credentials';
import { db } from './db';
import { FIRST_WORKSPACE } from './workspaces';

test('credentials sealed with an older key open as stale', () => {
  const [foo, bar, baz] = ['foo', 'bar', 'baz'].map((secret) =>
    deriveKey(secret.repeat(11))
  );

  const credential = { key: 'qux', type: 'api_key' as const };

  const sealed = seal(credential, bar!, 'provider:foo');

  expect([
    unsealWith(sealed, 'provider:foo', [bar!]),
    unsealWith(sealed, 'provider:foo', [foo!, bar!]),
    unsealWith(sealed, 'provider:foo', [foo!, baz!]),
  ]).toEqual([
    { stale: false, value: credential },
    { stale: true, value: credential },
    undefined,
  ]);
});

test('new credentials are sealed with the current key, never the previous one', () => {
  const [foo, bar, baz] = ['foo', 'bar', 'baz'].map((secret) =>
    secret.repeat(11)
  );

  const credential = { key: 'qux', type: 'api_key' as const };

  function sealedWith(secrets: Parameters<typeof keyring>[0], secret: string) {
    return unsealWith(
      seal(credential, keyring(secrets).current, 'provider:foo'),
      'provider:foo',
      [deriveKey(secret)]
    );
  }

  expect([
    sealedWith({ BETTER_AUTH_SECRET: foo! }, foo!),
    sealedWith(
      { BETTER_AUTH_SECRET: foo!, LAB_CREDENTIALS_KEY_PREVIOUS: bar! },
      foo!
    ),
    sealedWith(
      {
        BETTER_AUTH_SECRET: foo!,
        LAB_CREDENTIALS_KEY: baz!,
        LAB_CREDENTIALS_KEY_PREVIOUS: bar!,
      },
      baz!
    ),
  ]).toEqual([
    { stale: false, value: credential },
    { stale: false, value: credential },
    { stale: false, value: credential },
  ]);
});

test('a sealed secret opens only for the row it was sealed for', () => {
  const key = deriveKey('foo'.repeat(11));

  const sealed = seal('bar', key, 'connector:1');

  expect([
    unsealWith(sealed, 'connector:1', [key]),
    unsealWith(sealed, 'connector:2', [key]),
    unsealWith(sealed, 'provider:1', [key]),
  ]).toEqual([{ stale: false, value: 'bar' }, undefined, undefined]);
});

function unbound(value: unknown, key: Buffer) {
  const iv = randomBytes(12);

  const cipher = createCipheriv('aes-256-gcm', key, iv);

  const data = Buffer.concat([
    cipher.update(JSON.stringify(value)),
    cipher.final(),
  ]);

  return Buffer.concat([iv, cipher.getAuthTag(), data]).toString('base64');
}

test('stored secrets sealed with an older key or format are resealed with the current key', async () => {
  const older = deriveKey(env.BETTER_AUTH_SECRET);

  const newer = deriveKey(env.LAB_CREDENTIALS_KEY!);

  const credential = { key: 'foo', type: 'api_key' as const };

  await db.insert(schema.user).values({
    createdAt: new Date(),
    email: 'foo@bar.test',
    id: 'foo',
    name: 'foo',
    updatedAt: new Date(),
  });

  const [connector] = await db
    .insert(schema.connector)
    .values({
      name: 'foo',
      ownerId: 'foo',
      url: 'https://foo.test',
      workspaceId: FIRST_WORKSPACE,
    })
    .returning();

  await db.insert(schema.providerCredential).values([
    {
      credential: seal(credential, older, 'provider:foo'),
      providerId: 'foo',
      workspaceId: FIRST_WORKSPACE,
    },
    {
      credential: unbound(credential, newer),
      providerId: 'bar',
      workspaceId: FIRST_WORKSPACE,
    },
  ]);

  onTestFinished(async () => {
    await db.delete(schema.providerCredential);
  });

  await db
    .insert(schema.connectorAuth)
    .values({ connectorId: connector!.id, state: unbound(credential, older) });

  await resealSecrets();

  const providers = await db
    .select({
      id: schema.providerCredential.providerId,
      sealed: schema.providerCredential.credential,
    })
    .from(schema.providerCredential)
    .orderBy(schema.providerCredential.providerId);

  const [auth] = await db
    .select({ sealed: schema.connectorAuth.state })
    .from(schema.connectorAuth)
    .where(eq(schema.connectorAuth.connectorId, connector!.id));

  expect([
    ...providers.map(({ id, sealed }) =>
      unsealWith(sealed, `provider:${id}`, [newer])
    ),
    unsealWith(auth!.sealed, `connector:${connector!.id}`, [newer]),
  ]).toEqual([
    { stale: false, value: credential },
    { stale: false, value: credential },
    { stale: false, value: credential },
  ]);
});

function add(key: string) {
  return credentials(1).modify('qux', async (credential) => {
    const before = credential?.type === 'api_key' ? credential.key : '';

    return { key: `${before}${key}`, type: 'api_key' };
  });
}

test('reads and changes of one provider’s key take turns', async () => {
  const [, , read] = await Promise.all([
    add('foo'),
    add('bar'),
    credentials(1).read('qux'),
    credentials(1).delete('qux'),
    add('baz'),
  ]);

  expect([read, await credentials(1).read('qux')]).toEqual([
    { key: 'foobar', type: 'api_key' },
    { key: 'baz', type: 'api_key' },
  ]);

  await credentials(1).delete('qux');
});

test('a credential that is not a key counts as missing and is not logged', async () => {
  const log = spyOn(console, 'error').mockImplementation(() => undefined);

  await db.insert(schema.providerCredential).values({
    credential: sealSecret({ key: 1, type: 'api_key' }, 'provider:corge'),
    providerId: 'corge',
    workspaceId: FIRST_WORKSPACE,
  });

  onTestFinished(() => credentials(1).delete('corge'));

  expect({
    credential: await credentials(1).read('corge'),
    logged: log.mock.calls,
  }).toEqual({
    credential: undefined,
    logged: [['Unable to read the corge credential']],
  });
});

const foo = { key: 'foo', type: 'api_key' as const };

const bar = { key: 'bar', type: 'api_key' as const };

const current = deriveKey(env.LAB_CREDENTIALS_KEY!);

const older = deriveKey(env.BETTER_AUTH_SECRET);

function stored() {
  const table = schema.providerCredential;

  return db
    .select({
      credential: table.credential,
      providerId: table.providerId,
      workspaceId: table.workspaceId,
    })
    .from(table)
    .orderBy(table.workspaceId, table.providerId);
}

test('a key that can’t be looked up says so and is looked up again', async () => {
  const select = spyOn(db, 'select').mockImplementation(() => {
    throw new Error('foo');
  });

  const failed = await credentials(1).read('fred').catch(String);

  select.mockRestore();

  expect([failed, await credentials(1).read('fred')]).toEqual([
    'Error: Database connection lost while looking up this workspace’s keys.',
    undefined,
  ]);
});

test('a workspace reaches only its own credentials', async () => {
  const log = spyOn(console, 'error').mockImplementation(() => undefined);

  await withoutOldKeys();

  const workspaceId = await anotherWorkspace();

  const [first, second] = [credentials(1), credentials(workspaceId)];

  await first.modify('grault', async () => foo);

  const unset = [await second.read('grault'), await second.list()];

  await second.modify('grault', async (before) => before ?? bar);

  const rows = await stored();

  await resealSecrets();

  const kept = await stored();

  const listed = [await first.list(), await second.list()];

  await second.delete('grault');

  const left = [await first.read('grault'), await second.read('grault')];

  const remaining = await stored();

  await first.delete('grault');

  expect({
    kept,
    left,
    listed,
    logged: log.mock.calls,
    opened: rows.map(({ credential }) => [
      unsealWith(credential, 'provider:grault', [current])?.value,
      unsealWith(credential, 'workspace:2:provider:grault', [current])?.value,
    ]),
    remaining,
    unset,
  }).toEqual({
    kept: rows,
    left: [foo, undefined],
    listed: [
      [{ providerId: 'grault', type: 'api_key' }],
      [{ providerId: 'grault', type: 'api_key' }],
    ],
    logged: [],
    opened: [
      [foo, undefined],
      [undefined, bar],
    ],
    remaining: rows.slice(0, 1),
    unset: [undefined, []],
  });
});

test('a provider id that looks like another workspace’s row reaches only its own', async () => {
  const workspaceId = await anotherWorkspace();

  const [first, second] = [credentials(1), credentials(workspaceId)];

  await second.modify('foo', async () => bar);

  const read = [
    await first.read(`${workspaceId}/foo`),
    await first.read(`workspace:${workspaceId}:provider:foo`),
    await first.read('foo'),
  ];

  await first.modify(`${workspaceId}/foo`, async () => foo);

  const kept = await second.read('foo');

  await first.delete(`${workspaceId}/foo`);
  await second.delete('foo');

  expect({ kept, read }).toEqual({
    kept: bar,
    read: [undefined, undefined, undefined],
  });
});

test('only secrets sealed for a workspace open in it', async () => {
  const log = spyOn(console, 'error').mockImplementation(() => undefined);

  const workspaceId = await anotherWorkspace();

  const store = credentials(workspaceId);

  await db.insert(schema.providerCredential).values(
    [
      { credential: unbound(foo, current), providerId: 'garply' },
      {
        credential: seal(foo, current, 'provider:plugh'),
        providerId: 'plugh',
      },
      {
        credential: seal(foo, older, 'workspace:2:provider:waldo'),
        providerId: 'waldo',
      },
    ].map((row) => ({ ...row, workspaceId }))
  );

  onTestFinished(async () => {
    for (const id of ['garply', 'plugh', 'waldo']) {
      await store.delete(id);
    }
  });

  const [garply, plugh] = await stored();

  await resealSecrets();

  const [unprefixed, moved, rotated] = await stored();

  expect({
    kept: [unprefixed, moved],
    logged: log.mock.calls,
    read: [
      await store.read('garply'),
      await store.read('plugh'),
      await store.read('waldo'),
    ],
    rotated: unsealWith(rotated!.credential, 'workspace:2:provider:waldo', [
      current,
    ]),
  }).toEqual({
    kept: [garply, plugh],
    logged: [
      ['Unable to decrypt the garply credential'],
      ['Unable to decrypt the plugh credential'],
    ],
    read: [undefined, undefined, foo],
    rotated: { stale: false, value: foo },
  });
});

test('only the first workspace can use what runs on the server', async () => {
  const workspaceId = await anotherWorkspace();

  const store = credentials(workspaceId);

  await db.insert(schema.providerCredential).values({
    credential: sealSecret(foo, 'workspace:2:provider:vercel-sandbox'),
    providerId: 'vercel-sandbox',
    workspaceId,
  });

  onTestFinished(() => store.delete('vercel-sandbox'));

  expect({
    changed: await store
      .modify('vercel-sandbox', async () => bar)
      .catch(String),
    listed: await store.list(),
    read: await store.read('vercel-sandbox'),
  }).toEqual({
    changed: 'Error: Only the first workspace can use this provider.',
    listed: [],
    read: undefined,
  });
});
