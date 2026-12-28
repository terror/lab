import { expect, spyOn, test } from 'bun:test';

import { signIn, signInAdmin } from '../../test/auth';
import { call, connectProvider } from '../../test/client';
import app from '../app';
import { env } from '../env';

async function dictate(headers: Headers, type: string) {
  const form = new FormData();

  form.set('audio', new File(['foo'], 'foo'));
  form.set('type', type);

  const response = await app.request('/api/dictation', {
    body: form,
    headers,
    method: 'POST',
  });

  return [response.status, await response.json()];
}

test('recordings are written down through the gateway', async () => {
  const headers = await signIn();

  const missing = [
    (await call(headers, 'GET', '/dictation')).body,
    await dictate(headers, 'audio/mp4'),
  ];

  await connectProvider(await signInAdmin(), 'vercel-ai-gateway');

  const { preconnect } = fetch;

  const gateway = spyOn(globalThis, 'fetch').mockImplementation(
    Object.assign(() => Promise.resolve(Response.json({ text: ' bar ' })), {
      preconnect,
    })
  );

  const connected = [
    (await call(headers, 'GET', '/dictation')).body,
    await dictate(headers, 'audio/mp4'),
    (await dictate(headers, 'text/plain'))[0],
  ];

  const init = gateway.mock.calls[0]?.[1];

  gateway.mockResolvedValue(new Response('baz', { status: 500 }));

  expect({
    body: init?.body,
    connected,
    failed: await dictate(headers, 'audio/mp4'),
    key: new Headers(init?.headers).get('authorization'),
    missing,
  }).toEqual({
    body: JSON.stringify({ audio: 'Zm9v', mediaType: 'audio/mp4' }),
    connected: [{ available: true }, [200, { text: 'bar' }], 400],
    failed: [502, { error: 'Couldn’t write down what you said. Try again.' }],
    key: 'Bearer qux',
    missing: [
      { available: false },
      [
        409,
        {
          error:
            'Dictation needs a Vercel AI Gateway key. The admin can add one in Settings → Providers.',
        },
      ],
    ],
  });
});

test('dictation counts towards usage and the monthly limit', async () => {
  const headers = await signIn();

  await connectProvider(await signInAdmin(), 'vercel-ai-gateway');

  const { preconnect } = fetch;

  const replies = [{ durationInSeconds: 99.5, text: 'foo' }, { text: 'foo' }];

  spyOn(globalThis, 'fetch').mockImplementation(
    Object.assign(() => Promise.resolve(Response.json(replies.shift())), {
      preconnect,
    })
  );

  await dictate(headers, 'audio/mp4');
  await dictate(headers, 'audio/mp4');

  const { body } = await call(headers, 'GET', '/usage');

  env.LAB_MONTHLY_LIMIT = 0.005;

  expect({
    conversations: body.conversations,
    limited: await dictate(headers, 'audio/mp4'),
    models: body.models,
  }).toEqual({
    conversations: [],
    limited: [
      402,
      {
        error:
          'You’ve used this month’s $0.01 limit. Ask the admin to raise it.',
      },
    ],
    models: [
      {
        cost: expect.closeTo(101 * 0.000075),
        input: 0,
        model: 'openai/gpt-transcribe',
        name: 'GPT Transcribe',
        output: 0,
        provider: 'vercel-ai-gateway',
        responses: 0,
      },
    ],
  });
});
