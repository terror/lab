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

test('another workspace’s key is never used, listed, or changed here', async () => {
  await withoutOldKeys();

  const workspaceId = await anotherWorkspace();

  const sealed = seal(
    { key: 'foo', type: 'api_key' },
    deriveKey(env.LAB_CREDENTIALS_KEY!),
    'provider:grault'
  );

  const older = seal(
    { key: 'foo', type: 'api_key' },
    deriveKey(env.BETTER_AUTH_SECRET),
    'provider:garply'
  );

  await db.insert(schema.providerCredential).values([
    { credential: sealed, providerId: 'grault', workspaceId },
    { credential: older, providerId: 'garply', workspaceId },
  ]);

  const read = await credentials.read('grault');

  await credentials.modify('grault', async () => ({
    key: 'bar',
    type: 'api_key',
  }));

  const listed = await credentials.list();

  await resealSecrets();
  await credentials.delete('grault');

  expect({
    listed: listed.filter(({ providerId }) => providerId.startsWith('g')),
    read,
    rows: await db
      .select({
        credential: schema.providerCredential.credential,
        workspaceId: schema.providerCredential.workspaceId,
      })
      .from(schema.providerCredential)
      .where(eq(schema.providerCredential.workspaceId, workspaceId))
      .orderBy(schema.providerCredential.providerId),
  }).toEqual({
    listed: [{ providerId: 'grault', type: 'api_key' }],
    read: undefined,
    rows: [
      { credential: older, workspaceId },
      { credential: sealed, workspaceId },
    ],
  });
});

function add(key: string) {
  return credentials.modify('qux', async (credential) => {
    const before = credential?.type === 'api_key' ? credential.key : '';

    return { key: `${before}${key}`, type: 'api_key' };
  });
}

test('reads and changes of one provider’s key take turns', async () => {
  const [, , read] = await Promise.all([
    add('foo'),
    add('bar'),
    credentials.read('qux'),
    credentials.delete('qux'),
    add('baz'),
  ]);

  expect([read, await credentials.read('qux')]).toEqual([
    { key: 'foobar', type: 'api_key' },
    { key: 'baz', type: 'api_key' },
  ]);

  await credentials.delete('qux');
});

test('a credential that is not a key counts as missing and is not logged', async () => {
  const log = spyOn(console, 'error').mockImplementation(() => undefined);

  await db.insert(schema.providerCredential).values({
    credential: sealSecret({ key: 1, type: 'api_key' }, 'provider:corge'),
    providerId: 'corge',
    workspaceId: FIRST_WORKSPACE,
  });

  onTestFinished(() => credentials.delete('corge'));

  expect({
    credential: await credentials.read('corge'),
    logged: log.mock.calls,
  }).toEqual({
    credential: undefined,
    logged: [['Unable to read the corge credential']],
  });
});
