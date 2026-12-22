import { BACKGROUND_CONTEXT } from '@earendil-works/chord/context';
import { fauxAssistantMessage } from '@earendil-works/pi-ai';
import { AgentDoc } from '@earendil-works/pi-durable';
import { schema } from '@lab/db';
import { afterEach, expect, test } from 'bun:test';

import { signIn, signInAdmin } from '../../test/auth';
import { call, create } from '../../test/client';
import { script } from '../../test/models';
import { db } from '../core/db';
import { harness } from '../core/harness';

afterEach(async () => {
  await db.delete(schema.workspace);
});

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
