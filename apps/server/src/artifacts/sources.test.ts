import { fauxAssistantMessage } from '@earendil-works/pi-ai';
import { schema } from '@lab/db';
import { expect, onTestFinished, spyOn, test } from 'bun:test';
import { eq } from 'drizzle-orm';
import http from 'node:http';
import https from 'node:https';

import {
  answered,
  artifactChat,
  call,
  chat,
  settle,
  toolDetails,
  toolOutputs,
} from '../../test/client';
import { script, toolCall } from '../../test/models';
import { person } from '../../test/people';
import { db } from '../core/db';

const site = 'https://192.0.2.1';

function serve(respond: (path: string) => Response) {
  const asked: string[] = [];

  const server = Bun.serve({
    fetch: (request) => {
      const { pathname, search } = new URL(request.url);

      asked.push(pathname + search);

      return respond(pathname);
    },
    hostname: '127.0.0.1',
    port: 0,
  });

  onTestFinished(() => server.stop(true));

  spyOn(https, 'request').mockImplementation(((
    options: https.RequestOptions,
    done: (response: http.IncomingMessage) => void
  ) =>
    http.request(
      { ...options, host: '127.0.0.1', port: server.port, protocol: 'http:' },
      done
    )) as typeof https.request);

  return asked;
}

async function add(
  headers: Headers,
  app: { chat: number; id: string },
  args: object,
  value = 'approved'
) {
  script(
    toolCall('artifact_source_add', { ...app, minutes: 5, ...args }, 'qux'),
    fauxAssistantMessage('done')
  );

  const asked = await answered(headers, [['qux', value]]);

  return {
    details: (await toolDetails(headers, asked))[0],
    output: (await toolOutputs(headers, asked))[0],
  };
}

test('an app reads an address once its owner approves it, and keeps what it had when that fails', async () => {
  const { headers } = await person();

  const id = await artifactChat(headers);

  await settle(id);

  const app = { chat: id, id: 'bar' };

  const answers = [
    Response.json({ foo: 1 }),
    Response.json({ foo: 2 }),
    new Response('', { status: 500 }),
  ];

  const asked = serve(() => answers.shift() ?? new Response(''));

  const read = async () => {
    const { body, status } = await call(
      headers,
      'GET',
      `/conversations/${id}/artifacts/bar/sources/btc`
    );

    return { ...body, at: typeof body.at, status, wait: body.wait > 1000 };
  };

  const age = () =>
    db
      .update(schema.appSource)
      .set({ triedAt: new Date(0) })
      .where(eq(schema.appSource.conversationId, id));

  const url = `${site}/foo?from={today}`;

  const approval = {
    action: 'Let “Baz” read live data from 192.0.2.1',
    summary: [
      url,
      'Lab reads this exact address every 5 minutes while the app is open. The app can’t change it or send anything to it.',
    ],
  };

  const denied = await add(headers, app, { name: 'btc', url }, 'denied');

  const before = { asked: [...asked], read: await read() };

  const approved = await add(headers, app, { name: 'btc', url });

  const fresh = await read();

  await age();

  const refreshed = await read();

  await age();

  const failed = await read();

  const today = `/foo?from=${new Date().toISOString().slice(0, 10)}`;

  expect({ approved, asked, before, denied, failed, fresh, refreshed }).toEqual(
    {
      approved: {
        details: {
          approval: { ...approval, decision: 'approved' },
          source: {
            app: 'Baz',
            host: '192.0.2.1',
            id: 'bar',
            minutes: 5,
            name: 'btc',
          },
        },
        output:
          '"Baz" (bar) can read "btc" with lab.source. The address answered:\n\n{"foo":1}',
      },
      asked: [today, today, today],
      before: {
        asked: [],
        read: {
          at: 'undefined',
          error: 'This app has no live source called “btc” yet.',
          status: 404,
          wait: false,
        },
      },
      denied: {
        details: { approval: { ...approval, decision: 'denied' } },
        output: 'The user declined to let it read this address.',
      },
      failed: {
        at: 'string',
        error: '192.0.2.1 answered with 500',
        status: 200,
        value: '{"foo":2}',
        wait: true,
      },
      fresh: {
        at: 'string',
        error: null,
        status: 200,
        value: '{"foo":1}',
        wait: true,
      },
      refreshed: {
        at: 'string',
        error: null,
        status: 200,
        value: '{"foo":2}',
        wait: true,
      },
    }
  );
});

test('only a public https address that answers with JSON becomes a source', async () => {
  const { headers } = await person();

  const id = await artifactChat(headers);

  await settle(id);

  const app = { chat: id, id: 'bar' };

  serve((path) => {
    switch (path) {
      case '/moved':
        return Response.redirect('https://foo.test/bar');
      case '/long':
        return Response.json('a'.repeat(200_000));
      default:
        return new Response('<p>foo</p>');
    }
  });

  const refused = [];

  for (const path of ['/moved', '/long', '/page']) {
    refused.push(
      (await add(headers, app, { name: 'btc', url: `${site}${path}` })).output
    );
  }

  refused.push(
    (await add(headers, app, { name: 'btc', url: 'https://127.0.0.1/' })).output
  );

  script(
    ...['http://foo.test', 'https://foo@bar.test', 'https://foo.test/b ar'].map(
      (url) =>
        toolCall('artifact_source_add', {
          ...app,
          minutes: 5,
          name: 'btc',
          url,
        })
    ),
    fauxAssistantMessage('done')
  );

  const invalid = await toolOutputs(
    headers,
    await chat(headers, { content: 'foo' })
  );

  expect({ invalid, refused }).toEqual({
    invalid: Array.from(
      { length: 3 },
      () => 'Pass a complete https address without spaces.'
    ),
    refused: [
      'Nothing was added: 192.0.2.1 sends this address on to https://foo.test/bar.',
      'Nothing was added: 192.0.2.1 sent more than 200,000 characters.',
      'Nothing was added: 192.0.2.1 didn’t send JSON.',
      'Nothing was added: Lab can only reach public internet addresses.',
    ],
  });
});

test('the owner of an app sees and removes the addresses it reads', async () => {
  const { headers } = await person();
  const { headers: stranger } = await person();

  const id = await artifactChat(headers);

  await settle(id);

  serve(() => Response.json(1));

  const url = `${site}/foo`;

  await add(headers, { chat: id, id: 'bar' }, { name: 'btc', url });

  const path = `/conversations/${id}/artifacts/bar/sources`;

  const list = async () => (await call(headers, 'GET', path)).body;

  const remove = async (as: Headers) =>
    (await call(as, 'DELETE', `${path}/btc`)).status;

  expect({
    before: await list(),
    removed: [
      await remove(stranger),
      await remove(headers),
      await remove(headers),
    ],
    after: await list(),
  }).toEqual({
    before: { sources: [{ error: null, minutes: 5, name: 'btc', url }] },
    removed: [404, 204, 404],
    after: { sources: [] },
  });
});

test('copies and forks of an app keep its sources, and Lab lists and removes them', async () => {
  const { headers } = await person();

  const id = await artifactChat(headers);

  await settle(id);

  const app = { chat: id, id: 'bar' };

  serve(() => Response.json(1));

  await add(headers, app, { name: 'btc', url: `${site}/foo` });

  script(
    toolCall('artifact_copy', app),
    toolCall('chat_fork', { chat_id: id }),
    toolCall('artifact_source_remove', { ...app, name: 'btc' }),
    toolCall('artifact_source_remove', { ...app, name: 'btc' }),
    fauxAssistantMessage('done')
  );

  const outputs = await toolOutputs(
    headers,
    await chat(headers, { content: 'foo' })
  );

  const [copied = 0, forked = 0] = outputs.map((output) =>
    Number(/chat,? (\d+)/.exec(output)?.[1])
  );

  const states = [];

  for (const place of [id, copied, forked]) {
    script(
      toolCall('artifact_state_read', { chat: place, id: 'bar' }),
      fauxAssistantMessage('done')
    );

    states.push(
      ...(await toolOutputs(headers, await chat(headers, { content: 'foo' })))
    );
  }

  const kept =
    '"Baz" (bar) has nothing saved.\n\nIt reads live data with lab.source:\nbtc: https://192.0.2.1/foo (every 5 min)';

  expect({ removed: outputs.slice(2), states }).toEqual({
    removed: [
      '"Baz" (bar) no longer reads "btc".',
      '"Baz" has no live source called "btc".',
    ],
    states: ['"Baz" (bar) has nothing saved.', kept, kept],
  });
});
