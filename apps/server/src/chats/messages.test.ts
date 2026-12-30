import { BACKGROUND_CONTEXT } from '@earendil-works/chord/context';
import { type Message, fauxAssistantMessage } from '@earendil-works/pi-ai';
import { AgentDoc } from '@earendil-works/pi-durable';
import { expect, onTestFinished, setSystemTime, spyOn, test } from 'bun:test';

import { signIn } from '../../test/auth';
import {
  call,
  chat,
  create,
  entries,
  idle,
  pendingToolCall,
} from '../../test/client';
import { script, toolCall } from '../../test/models';
import { harness } from '../core/harness';
import {
  MESSAGE_LENGTH,
  selectConnectors,
  stopAnswer,
  submitMessage,
} from './messages';
import { sharedAgent, sharedExtensions } from './sharing';

test('messages longer than the limit are rejected', async () => {
  const headers = await signIn();

  const id = await create(headers);

  const [first] = await entries(headers, id);

  const content = 'a'.repeat(MESSAGE_LENGTH + 1);

  const rejected = {
    body: { error: 'This message is too long' },
    status: 400,
  };

  expect(
    await Promise.all([
      call(headers, 'POST', '/conversations', { content }),
      call(headers, 'POST', `/conversations/${id}/messages`, { content }),
      call(headers, 'POST', `/conversations/${id}/branches`, {
        content,
        entryId: first!.id,
        kind: 'edit',
      }),
    ])
  ).toEqual([rejected, rejected, rejected]);
});

test('messages need text or an attachment', async () => {
  const headers = await signIn();

  expect(
    await call(headers, 'POST', '/conversations', { content: ' ' })
  ).toEqual({
    body: { error: 'A message needs text or an attachment' },
    status: 400,
  });
});

test('images need a model that reads them', async () => {
  const headers = await signIn();

  const image = {
    data: 'Zm9v',
    mimeType: 'image/png',
    name: 'foo',
    type: 'image',
  };

  expect(
    await call(headers, 'POST', '/conversations', {
      attachments: [image],
      content: 'foo',
      model: { id: 'alibaba/qwen3-coder', provider: 'vercel-ai-gateway' },
    })
  ).toEqual({ body: { error: 'This model can’t read images' }, status: 400 });

  const id = await create(headers);

  await call(headers, 'PUT', `/conversations/${id}/model`, {
    id: 'alibaba/qwen3-coder',
    provider: 'vercel-ai-gateway',
  });

  expect(
    await call(headers, 'POST', `/conversations/${id}/messages`, {
      attachments: [image],
      content: 'bar',
    })
  ).toEqual({ body: { error: 'This model can’t read images' }, status: 400 });

  await call(headers, 'PUT', `/conversations/${id}/model`, {
    id: 'anthropic/claude-haiku-5.5',
    provider: 'vercel-ai-gateway',
  });

  expect(
    await call(headers, 'POST', `/conversations/${id}/messages`, {
      attachments: [image],
      content: 'bar',
    })
  ).toEqual({ body: { id: expect.any(Number) }, status: 202 });

  await idle(id);
});

test('attachment names are escaped in the prompt', async () => {
  onTestFinished(() => {
    setSystemTime();
  });

  setSystemTime(new Date('2030-01-01T12:00:00Z'));

  const headers = await signIn();

  const seen: Message[] = [];

  script(({ messages }) => {
    seen.push(...messages);

    return fauxAssistantMessage('foo');
  });

  await chat(headers, {
    attachments: [{ name: 'foo"<bar>&', text: 'baz', type: 'file' }],
    content: 'foo',
  });

  expect(
    seen.flatMap(({ content, role }) => (role === 'user' ? [content] : []))
  ).toEqual([
    '<sent>Tuesday, January 1, 2030 at 12:00 PM</sent>\nfoo\n\n<file name="foo&quot;&lt;bar&gt;&amp;">\nbaz\n</file>',
  ]);
});

test('attachments must fit the model context window', async () => {
  const headers = await signIn();

  const id = await create(headers);

  expect(
    await call(headers, 'POST', `/conversations/${id}/messages`, {
      attachments: [
        { name: 'foo.txt', text: 'x'.repeat(256_001), type: 'file' },
      ],
      content: 'bar',
    })
  ).toEqual({
    body: {
      error: 'These files have too much text for anthropic/claude-sonnet-5.5',
    },
    status: 400,
  });
});

test('stopping an answer returns the messages it withdrew even if naming the chat fails', async () => {
  const headers = await signIn();

  script(toolCall('ask_user', { options: ['foo', 'bar'], question: 'baz' }));

  const { body } = await call(headers, 'POST', '/conversations', {
    content: 'foo',
  });

  await pendingToolCall(headers, body.id);

  const draft = {
    attachments: [{ name: 'foo', text: 'bar', type: 'file' }],
    content: 'baz',
  };

  await call(headers, 'POST', `/conversations/${body.id}/messages`, draft);

  const conversation = await harness().conversation(
    body.id,
    BACKGROUND_CONTEXT
  );

  if (!conversation) {
    throw new Error('missing conversation');
  }

  const logged = spyOn(console, 'error').mockImplementation(() => undefined);

  const error = new Error('foo');

  spyOn(conversation, 'commit').mockRejectedValueOnce(error);

  const open = harness().conversation.bind(harness());

  spyOn(harness(), 'conversation').mockImplementation(async (id, context) =>
    id === conversation.id ? conversation : open(id, context)
  );

  expect(
    await call(headers, 'POST', `/conversations/${body.id}/abort`)
  ).toEqual({ body: { withdrawn: [draft] }, status: 200 });

  expect(logged.mock.calls).toEqual([[error]]);
});

test('stopping an answer returns a message that arrives meanwhile', async () => {
  const headers = await signIn();

  script(toolCall('ask_user', { options: ['foo', 'bar'], question: 'baz' }));

  const { body } = await call(headers, 'POST', '/conversations', {
    content: 'foo',
  });

  await pendingToolCall(headers, body.id);

  const conversation = (await harness().conversation(
    body.id,
    BACKGROUND_CONTEXT
  ))!;

  const abort = conversation.abort.bind(conversation);

  spyOn(conversation, 'abort').mockImplementationOnce(async (...args) => {
    await submitMessage(conversation, {
      attachments: [],
      content: 'bar',
      writer: { kind: 'owner' },
    });

    return abort(...args);
  });

  expect(await stopAnswer('foo', conversation)).toEqual([
    { attachments: [], content: 'bar' },
  ]);
});

test('a chat shared while a message is sent keeps only the shared tools', async () => {
  const conversation = await harness().createConversation(
    { ownership: { kind: 'ownerless' } },
    BACKGROUND_CONTEXT
  );

  await Promise.all([
    selectConnectors(conversation, 'foo'),
    conversation.configure(sharedAgent, BACKGROUND_CONTEXT),
  ]);

  const agent = await harness().snapshot(
    AgentDoc,
    conversation.id,
    BACKGROUND_CONTEXT
  );

  expect(agent?.extensions).toEqual([...sharedExtensions]);
});
