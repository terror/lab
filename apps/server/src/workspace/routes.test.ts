import { BACKGROUND_CONTEXT } from '@earendil-works/chord/context';
import { fauxAssistantMessage } from '@earendil-works/pi-ai';
import { AgentDoc, type ConversationId } from '@earendil-works/pi-durable';
import { schema } from '@lab/db';
import { afterEach, expect, test } from 'bun:test';

import { signIn, signInAdmin } from '../../test/auth';
import {
  branch,
  call,
  chat,
  create,
  entries,
  resetWorkspace,
  saying,
  settle,
} from '../../test/client';
import { script } from '../../test/models';
import { db } from '../core/db';
import { harness } from '../core/harness';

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

test('commands choose the models people may use', async () => {
  const [admin, headers] = await Promise.all([signInAdmin(), signIn()]);

  const say = saying(admin);

  const change = async (
    model: { id: string; provider: string },
    yes: boolean
  ) =>
    say(yes ? 'model_allow' : 'model_block', 'PATCH', '/workspace/models', {
      allowed: yes,
      model: `${model.provider}/${model.id}`,
    });

  const blocked = async () =>
    (await say('model_all', 'GET', '/workspace/models'))
      .split('\n')
      .filter((line) => line.endsWith('Not allowed'))
      .map((line) => line.split(' ')[0]);

  const answers = [
    await blocked(),
    await change(haiku, false),
    await blocked(),
    await change(haiku, false),
    await change(haiku, true),
    await blocked(),
    await change({ id: 'foo', provider: 'bar' }, true),
    await change(haiku, false),
    await say('model_allow_all', 'PUT', '/workspace/models', { allowed: null }),
    await blocked(),
    await saying(headers)('model_block', 'PATCH', '/workspace/models', {
      allowed: false,
      model: `${haiku.provider}/${haiku.id}`,
    }),
  ];

  const stopped =
    'People can’t use this model any more. Models you connect later stay blocked until you allow them.';

  expect(answers).toEqual([
    [],
    stopped,
    [`${haiku.provider}/${haiku.id}`],
    stopped,
    'People can use this model',
    [],
    '{"error":"Model not found"}',
    stopped,
    'People can use every model',
    [],
    '{"error":"Only the admin can do this"}',
  ]);
});

test('two models blocked at the same time are both blocked', async () => {
  const admin = await signInAdmin();

  const { body } = await call(admin, 'GET', '/models');

  const [first, second] = body.models.filter(
    ({ id }: { id: string }) => id !== body.default?.id
  );

  const block = async ({ id, provider }: { id: string; provider: string }) =>
    call(admin, 'PATCH', '/workspace/models', {
      allowed: false,
      model: `${provider}/${id}`,
    });

  const answers = await Promise.all([block(first), block(second)]);

  const after = await call(admin, 'GET', '/workspace/models');

  expect({
    allowed: after.body.allowed.length,
    statuses: answers.map(({ status }) => status),
  }).toEqual({ allowed: body.models.length - 2, statuses: [204, 204] });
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

test('a chat goes on only with a model the admin allows', async () => {
  const headers = await signIn();

  const id = await chat(headers, { content: 'foo', model: sonnet });

  const entryId = (await entries(headers, id)).at(-1)?.id;

  await allow(await signInAdmin(), [sonnet]);

  const path = `/conversations/${id}`;

  const refused = {
    body: { error: 'This model isn’t available. Choose another one.' },
    status: 400,
  };

  expect([
    await call(headers, 'PUT', `${path}/model`, haiku),
    await call(headers, 'POST', `${path}/retry`, { model: haiku }),
    await call(headers, 'POST', `${path}/branches`, {
      entryId,
      kind: 'retry',
      model: haiku,
    }),
  ]).toEqual([refused, refused, refused]);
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
