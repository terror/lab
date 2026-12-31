import { trialVerdict } from '@lab/protocol/local';
import { expect, onTestFinished, test } from 'bun:test';

import { signInAdmin } from '../../test/auth';
import { call } from '../../test/client';
import { tryLocal } from './try-local';

const calls = {
  delta: {
    tool_calls: [
      {
        function: { arguments: '{"a":2,"b":3}', name: 'add' },
        id: 'foo',
        index: 0,
        type: 'function',
      },
    ],
  },
  index: 0,
};

const says = { delta: { content: 'foo' }, index: 0 };

function answer(choice: object, input: number) {
  return new Response(
    [
      { choices: [choice] },
      { choices: [{ delta: {}, finish_reason: 'stop', index: 0 }] },
      { choices: [], usage: { completion_tokens: 1, prompt_tokens: input } },
    ]
      .map((chunk) => `data: ${JSON.stringify(chunk)}\n\n`)
      .concat('data: [DONE]\n\n')
      .join(''),
    { headers: { 'content-type': 'text/event-stream' } }
  );
}

test('trying a local model says whether it works with Lab', async () => {
  const headers = await signInAdmin();

  async function trial(
    respond: (tools: boolean) => Promise<Response> | Response,
    window = 100_000
  ) {
    const server = Bun.serve({
      fetch: async (request) => {
        if (request.method === 'GET') {
          return Response.json({
            data: [{ id: 'foo', max_model_len: window }],
          });
        }

        const body = (await request.json()) as { tools?: unknown[] };

        return respond((body.tools ?? []).length > 0);
      },
      hostname: '127.0.0.1',
      port: 0,
    });

    onTestFinished(() => server.stop(true));

    await call(headers, 'PUT', '/providers/local', {
      method: 'api_key',
      settings: { address: server.url.origin },
    });
  }

  const disconnect = () => call(headers, 'DELETE', '/providers/local');

  onTestFinished(async () => {
    await disconnect();
  });

  const attempt = () =>
    call(headers, 'POST', '/providers/local/try', { id: 'foo' });

  await trial((tools) => answer(tools ? calls : says, 15_000_000));

  const ready = await attempt();

  await trial(() => answer(says, 1));

  const toolless = await attempt();

  await trial(() => answer(says, 1), 4096);

  const small = await attempt();

  await trial(() => new Response('bar', { status: 400 }));

  const failed = await attempt();

  await trial(async () => {
    await Bun.sleep(1_000);

    return answer(calls, 1);
  });

  const slow = await tryLocal('foo', 50);

  const missing = await call(headers, 'POST', '/providers/local/try', {
    id: 'bar',
  });

  await disconnect();

  expect({
    disconnected: await attempt(),
    failed: failed.body,
    missing,
    ready: ready.body,
    slow,
    small: small.body,
    toolless: toolless.body,
  }).toEqual({
    disconnected: missing,
    failed: { kind: 'failed', message: '400 bar', verdict: '400 bar' },
    missing: { body: { error: 'Model not found' }, status: 404 },
    ready: {
      kind: 'ready',
      seconds: 1,
      verdict: trialVerdict({ kind: 'ready', seconds: 1 }),
    },
    slow: { kind: 'slow' },
    small: {
      kind: 'small_context',
      verdict: trialVerdict({ kind: 'small_context' }),
    },
    toolless: {
      kind: 'toolless',
      verdict: trialVerdict({ kind: 'toolless' }),
    },
  });
});
