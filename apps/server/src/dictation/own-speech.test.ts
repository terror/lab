import { expect, onTestFinished, test } from 'bun:test';

import { signIn, signInAdmin } from '../../test/auth';
import { call, dictate } from '../../test/client';
import { env } from '../env';

function serve(respond: (request: Request) => Promise<Response> | Response) {
  const server = Bun.serve({ fetch: respond, hostname: '127.0.0.1', port: 0 });

  onTestFinished(() => server.stop(true));

  return server.url.origin;
}

function connect(headers: Headers, address: string) {
  onTestFinished(async () => {
    await call(headers, 'DELETE', '/providers/speech');
  });

  return call(headers, 'PUT', '/providers/speech', {
    apiKey: 'qux',
    method: 'api_key',
    settings: { address, model: 'bob' },
  });
}

test('a speech server writes down recordings, whatever the monthly limit', async () => {
  const headers = await signIn();

  const requests: unknown[] = [];

  const replies = [
    Response.json({ text: '' }),
    Response.json({ text: ' bar ' }),
    new Response('baz', { status: 500 }),
  ];

  const address = serve(async (request) => {
    const form = await request.formData();

    const file = form.get('file');

    requests.push([
      new URL(request.url).pathname,
      request.headers.get('authorization'),
      form.get('model'),
      file instanceof File && [file.name, file.size, file.type],
    ]);

    return replies.shift() ?? Response.error();
  });

  env.LAB_MONTHLY_LIMIT = 0;

  expect({
    connected: await connect(await signInAdmin(), `${address}/v1/`),
    status: (await call(headers, 'GET', '/dictation')).body,
    written: await dictate(headers, 'audio/mp4'),
    failed: await dictate(headers, 'audio/ogg'),
    requests,
  }).toEqual({
    connected: { body: null, status: 204 },
    status: { available: true, own: true },
    written: [200, { text: 'bar' }],
    failed: [502, { error: 'Couldn’t write down what you said. Try again.' }],
    requests: [
      ['dictation.webm', 806, 'audio/webm'],
      ['dictation.mp4', 3, 'audio/mp4'],
      ['dictation.ogg', 3, 'audio/ogg'],
    ].map((file) => ['/v1/audio/transcriptions', 'Bearer qux', 'bob', file]),
  });
});

test('a speech server that can’t be used is not connected', async () => {
  const headers = await signInAdmin();

  async function check(respond: () => Response, error: string) {
    const address = serve(respond);

    expect(await connect(headers, address)).toEqual({
      body: { error: error.replace('ADDRESS', address) },
      status: 400,
    });
  }

  await check(
    () => new Response('foo', { status: 401 }),
    'This server needs a valid API key'
  );

  await check(
    () => new Response('foo'),
    'The server at ADDRESS can’t write down recordings from a browser. Check its model, and that it accepts WebM.'
  );

  expect(await connect(headers, 'http://169.254.169.254')).toEqual({
    body: { error: 'Couldn’t reach a speech server at http://169.254.169.254' },
    status: 400,
  });
});
