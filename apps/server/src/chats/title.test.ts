import { contentText, fauxAssistantMessage } from '@earendil-works/pi-ai';
import { plainTitle } from '@lab/harness';
import { expect, spyOn, test } from 'bun:test';

import { signIn } from '../../test/auth';
import { call, idle, pendingToolCall } from '../../test/client';
import { script, toolCall } from '../../test/models';
import { models } from '../models/models';

test('titles are written by the helper model from a short transcript', async () => {
  const complete = spyOn(models, 'completeSimple');

  const { body } = await call(await signIn(), 'POST', '/conversations', {
    content: 'foo'.repeat(1_000),
    model: { id: 'alibaba/qwen3-coder', provider: 'vercel-ai-gateway' },
  });

  await idle(body.id);

  const [model, request] = complete.mock.calls.at(-1) ?? [];

  expect({
    model: model?.id,
    transcript: contentText(request?.messages[0]?.content ?? '', '').split(
      '\n\n'
    )[0],
  }).toEqual({
    model: 'anthropic/claude-haiku-5.5',
    transcript: `user: ${'foo'.repeat(1_000).slice(0, 2_000)}`,
  });

  complete.mockRestore();
});

test('the chat’s own model writes the title when the helper model fails', async () => {
  const complete = spyOn(models, 'completeSimple').mockResolvedValueOnce(
    fauxAssistantMessage('', { errorMessage: 'foo', stopReason: 'error' })
  );

  const headers = await signIn();

  const { body } = await call(headers, 'POST', '/conversations', {
    content: 'foo',
    model: { id: 'alibaba/qwen3-coder', provider: 'vercel-ai-gateway' },
  });

  await idle(body.id);

  expect({
    models: complete.mock.calls.map(([model]) => model.id),
    title: (await call(headers, 'GET', `/conversations/${body.id}`)).body.title,
  }).toEqual({
    models: ['anthropic/claude-haiku-5.5', 'alibaba/qwen3-coder'],
    title: 'foo',
  });

  complete.mockRestore();
});

test('a rename during title generation is kept', async () => {
  const headers = await signIn();

  const complete = models.completeSimple.bind(models);

  const { promise: created, resolve } = Promise.withResolvers<number>();

  const spy = spyOn(models, 'completeSimple').mockImplementationOnce(
    async (...args) => {
      await call(headers, 'PATCH', `/conversations/${await created}`, {
        title: 'bar',
      });

      return complete(...args);
    }
  );

  const { body } = await call(headers, 'POST', '/conversations', {
    content: 'foo',
  });

  resolve(body.id);

  await idle(body.id);

  spy.mockRestore();

  expect(
    (await call(headers, 'GET', `/conversations/${body.id}`)).body.title
  ).toBe('bar');
});

test('a chat stopped before it answers still gets a title', async () => {
  const headers = await signIn();

  script(toolCall('ask_user', { options: ['bar', 'baz'], question: 'foo' }));

  const { body } = await call(headers, 'POST', '/conversations', {
    content: 'foo',
  });

  await pendingToolCall(headers, body.id);

  await call(headers, 'POST', `/conversations/${body.id}/abort`);

  await idle(body.id);

  expect(
    (await call(headers, 'GET', `/conversations/${body.id}`)).body.title
  ).toBe('foo');
});

test('stopping a chat over and over asks for one title', async () => {
  const headers = await signIn();

  const complete = models.completeSimple.bind(models);

  const helper = spyOn(models, 'completeSimple').mockImplementation(
    async (...args) => {
      await Bun.sleep(100);

      return complete(...args);
    }
  );

  script(toolCall('ask_user', { options: ['bar', 'baz'], question: 'foo' }));

  const { body } = await call(headers, 'POST', '/conversations', {
    content: 'foo',
  });

  await pendingToolCall(headers, body.id);

  for (let stop = 0; stop < 3; stop++) {
    await call(headers, 'POST', `/conversations/${body.id}/abort`);
  }

  await idle(body.id);

  expect(helper).toHaveBeenCalledTimes(1);

  helper.mockRestore();
});

function plain(value: string, expected: string) {
  expect(plainTitle(value)).toBe(expected);
}

test('generated titles are plain text', () => {
  plain('**Foo Bar**', 'Foo Bar');
  plain('"Foo Bar."', 'Foo Bar');
  plain('# Foo `bar`', 'Foo bar');
  plain('Foo\nBar', 'Foo');
  plain('foo_bar __baz__', 'foo_bar baz');
});
