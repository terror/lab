import { schema } from '@lab/db';
import { expect, test } from 'bun:test';
import { eq } from 'drizzle-orm';

import { signIn, signInAdmin } from '../../test/auth';
import { call } from '../../test/client';
import { apiKey, credentials } from '../core/credentials';
import { db } from '../core/db';
import { FIRST_WORKSPACE } from '../core/workspaces';

async function groq(headers: Headers) {
  const { body } = await call(headers, 'GET', '/providers');

  const models = await call(headers, 'GET', '/models');

  return {
    models: models.body.models.some(
      ({ provider }: { provider: string }) => provider === 'groq'
    ),
    provider: body.providers.find(({ id }: { id: string }) => id === 'groq'),
  };
}

function expected(configured: boolean) {
  return {
    models: configured,
    provider: {
      configured,
      fields: [{ id: 'apiKey', label: 'API key', secret: true }],
      id: 'groq',
      kind: 'model',
      kindLabel: 'Models',
      name: 'Groq',
    },
  };
}

test('provider keys can be added and removed', async () => {
  const headers = await signInAdmin();

  expect(await groq(headers)).toEqual(expected(false));

  expect(
    await call(headers, 'PUT', '/providers/groq', {
      apiKey: 'foo-bar-baz',
      method: 'api_key',
    })
  ).toEqual({ body: null, status: 204 });

  expect(await groq(headers)).toEqual(expected(true));

  expect(
    await call(headers, 'PUT', '/providers/groq', {
      apiKey: 'qux',
      method: 'api_key',
      onlyNew: true,
    })
  ).toEqual({
    body: {
      error: 'Groq is already connected. Change it in Settings → Providers.',
    },
    status: 409,
  });

  expect(await apiKey(FIRST_WORKSPACE, 'groq')).toBe('foo-bar-baz');

  const [row] = await db
    .select()
    .from(schema.providerCredential)
    .where(eq(schema.providerCredential.providerId, 'groq'));

  expect(row?.credential.includes('foo-bar-baz')).toBe(false);

  expect(await call(headers, 'DELETE', '/providers/groq')).toEqual({
    body: null,
    status: 204,
  });

  expect(await groq(headers)).toEqual(expected(false));
});

test('unknown providers are rejected', async () => {
  expect(
    await call(await signInAdmin(), 'PUT', '/providers/foo', {
      apiKey: 'bar',
      method: 'api_key',
    })
  ).toEqual({ body: { error: 'Provider not found' }, status: 404 });
});

test('environment variables do not configure providers', async () => {
  const headers = await signInAdmin();

  process.env.GROQ_API_KEY = 'foo';

  try {
    expect(await groq(headers)).toEqual(expected(false));
  } finally {
    delete process.env.GROQ_API_KEY;
  }
});

test('keys that cannot be decrypted count as disconnected', async () => {
  const headers = await signInAdmin();

  await db.insert(schema.providerCredential).values({
    credential: 'Zm9v',
    providerId: 'mistral',
    workspaceId: FIRST_WORKSPACE,
  });

  try {
    const providers = await call(headers, 'GET', '/providers');

    const models = await call(headers, 'GET', '/models');

    expect({
      mistral: providers.body.providers.find(
        ({ id }: { id: string }) => id === 'mistral'
      ),
      models: models.status,
    }).toEqual({
      mistral: {
        configured: false,
        fields: [{ id: 'apiKey', label: 'API key', secret: true }],
        id: 'mistral',
        kind: 'model',
        kindLabel: 'Models',
        name: 'Mistral',
      },
      models: 200,
    });
  } finally {
    await db
      .delete(schema.providerCredential)
      .where(eq(schema.providerCredential.providerId, 'mistral'));
  }
});

test('providers with extra fields store them with the key', async () => {
  const headers = await signInAdmin();

  const missing = await call(headers, 'PUT', '/providers/vercel-sandbox', {
    apiKey: 'foo',
    method: 'api_key',
    settings: { projectId: 'bar' },
  });

  await call(headers, 'PUT', '/providers/vercel-sandbox', {
    apiKey: 'foo',
    method: 'api_key',
    settings: { projectId: 'bar', teamId: 'baz' },
  });

  const stored = await credentials(1).read('vercel-sandbox');

  await call(headers, 'DELETE', '/providers/vercel-sandbox');

  expect({ missing, stored }).toEqual({
    missing: { body: { error: 'Team ID is required' }, status: 400 },
    stored: {
      env: { projectId: 'bar', teamId: 'baz' },
      key: 'foo',
      type: 'api_key',
    },
  });
});

test('only the admin manages providers', async () => {
  const admin = await signInAdmin();
  const user = await signIn();

  expect({
    admin: (await call(admin, 'GET', '/profile')).body,
    providers: await call(user, 'GET', '/providers'),
    user: (await call(user, 'GET', '/profile')).body,
  }).toEqual({
    admin: { admin: true },
    providers: { body: { error: 'Only the admin can do this' }, status: 403 },
    user: { admin: false },
  });
});
