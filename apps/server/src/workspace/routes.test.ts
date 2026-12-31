import { BACKGROUND_CONTEXT } from '@earendil-works/chord/context';
import { fauxAssistantMessage } from '@earendil-works/pi-ai';
import { AgentDoc, type ConversationId } from '@earendil-works/pi-durable';
import { schema } from '@lab/db';
import { afterEach, expect, test } from 'bun:test';
import { eq } from 'drizzle-orm';

import { signIn, signInAdmin } from '../../test/auth';
import {
  anotherWorkspace,
  branch,
  call,
  chat,
  create,
  entries,
  resetWorkspace,
  settle,
} from '../../test/client';
import { script } from '../../test/models';
import { db } from '../core/db';
import { harness } from '../core/harness';
import { saveWorkspace, workspaceSettings } from '../models/models';

afterEach(resetWorkspace);

test('new chats start with the default model the admin chose', async () => {
  const admin = await signInAdmin();
  const headers = await signIn();

  const model = {
    id: 'anthropic/claude-haiku-5.5',
    provider: 'vercel-ai-gateway',
    thinkingLevel: 'off',
  };

  const save = async (by: Headers, id: string) => {
    const { status } = await call(by, 'PUT', '/workspace/default-model', {
      ...model,
      id,
    });

    return status;
  };

  expect([
    await save(headers, model.id),
    await save(admin, 'foo'),
    await save(admin, 'anthropic/claude-sonnet-5.5'),
    await save(admin, model.id),
  ]).toEqual([403, 400, 204, 204]);

  script(fauxAssistantMessage('bar'));

  const agent = await harness().snapshot(
    AgentDoc,
    await create(headers),
    BACKGROUND_CONTEXT
  );

  const { body } = await call(headers, 'GET', '/models');

  expect([body.default, agent?.model]).toEqual([
    model,
    { modelId: model.id, provider: model.provider },
  ]);
});

const haiku = {
  id: 'anthropic/claude-haiku-5.5',
  provider: 'vercel-ai-gateway',
};

const sonnet = {
  id: 'anthropic/claude-sonnet-5.5',
  provider: 'vercel-ai-gateway',
};

async function answeredBy(headers: Headers, id: ConversationId) {
  await settle(id);

  return (await entries(headers, id)).flatMap(({ model }) =>
    model?.[0]?.role === 'assistant' ? [model[0].model] : []
  );
}

async function allow(by: Headers, allowed: unknown) {
  return (await call(by, 'PUT', '/workspace/models', { allowed })).status;
}

test('only the models the admin allows can answer', async () => {
  const admin = await signInAdmin();
  const headers = await signIn();

  const id = await chat(headers, { content: 'foo', model: haiku });

  const before = await call(admin, 'GET', '/workspace/models');

  expect([
    await allow(headers, [sonnet]),
    await allow(admin, []),
    await allow(admin, [haiku]),
    await allow(admin, [sonnet, { id: 'foo', provider: 'bar' }]),
  ]).toEqual([403, 400, 400, 204]);

  const listed = await call(headers, 'GET', '/models');

  const refused = await call(headers, 'POST', '/conversations', {
    content: 'foo',
    model: haiku,
  });

  await call(headers, 'POST', `/conversations/${id}/messages`, {
    content: 'bar',
  });

  const after = await answeredBy(headers, id);

  expect(await allow(admin, null)).toBe(204);

  expect({
    after,
    listed: {
      limited: listed.body.limited,
      models: listed.body.models.map((model: { id: string }) => model.id),
    },
    refused,
    restored: (await call(headers, 'GET', '/models')).body.models.length,
    used: before.body.used.some(
      ({ id: used }: { id: string }) => used === haiku.id
    ),
  }).toEqual({
    after: [haiku.id, sonnet.id],
    listed: { limited: true, models: [sonnet.id] },
    refused: {
      body: { error: 'This model isn’t available. Choose another one.' },
      status: 400,
    },
    restored: 3,
    used: true,
  });
});

test('retrying and editing move a chat off a model that is no longer allowed', async () => {
  const admin = await signInAdmin();
  const headers = await signIn();

  const id = await chat(headers, { content: 'foo', model: haiku });

  const items = await entries(headers, id);

  const said = (role: string) =>
    items.find(({ model }) => model?.[0]?.role === role)?.id;

  await allow(admin, [sonnet]);

  const retried = await branch(headers, id, {
    entryId: said('assistant'),
    kind: 'retry',
  });

  const edited = await branch(headers, id, {
    content: 'bar',
    entryId: said('user'),
    kind: 'edit',
  });

  expect([
    await answeredBy(headers, retried),
    await answeredBy(headers, edited),
  ]).toEqual([[sonnet.id], [sonnet.id]]);
});

test('an allowed list with nothing connected never opens every model again', async () => {
  const headers = await signIn();

  await db
    .update(schema.workspace)
    .set({ allowedModels: [{ id: 'foo', provider: 'bar' }] });

  const { body } = await call(headers, 'GET', '/models');

  expect([
    body,
    await call(headers, 'POST', '/conversations', { content: 'foo' }),
  ]).toEqual([
    { default: null, limited: true, models: [] },
    {
      body: {
        error:
          'None of the allowed models are connected. Ask the admin to choose one.',
      },
      status: 400,
    },
  ]);
});

test('settings stay in their workspace', async () => {
  const id = await anotherWorkspace();

  await db
    .update(schema.workspace)
    .set({ imageModel: 'foo' })
    .where(eq(schema.workspace.id, id));

  const before = await workspaceSettings(1);

  await saveWorkspace(1, { imageModel: 'bar' });

  const saved = await db
    .select({
      id: schema.workspace.id,
      imageModel: schema.workspace.imageModel,
    })
    .from(schema.workspace)
    .orderBy(schema.workspace.id);

  expect({ before: before?.imageModel, saved }).toEqual({
    before: null,
    saved: [
      { id: 1, imageModel: 'bar' },
      { id, imageModel: 'foo' },
    ],
  });
});
