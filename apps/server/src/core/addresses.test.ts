import { expect, mock, onTestFinished, test } from 'bun:test';
import * as dns from 'node:dns/promises';
import { brotliCompressSync, deflateSync, gzipSync } from 'node:zlib';

import {
  guardedFetch,
  isLinkLocal,
  isPrivateAddress,
  limitResponses,
} from './addresses';

test('servers on this computer aren’t link-local', () => {
  const addresses = [
    '0.250.250.254',
    '127.0.0.1',
    '169.254.169.254',
    'fe80::1',
  ];

  expect(addresses.filter(isLinkLocal)).toEqual(['169.254.169.254', 'fe80::1']);
});

test('private network addresses are recognized', () => {
  const addresses = [
    '8.8.8.8',
    '10.0.0.1',
    '100.64.0.1',
    '127.0.0.1',
    '169.254.169.254',
    '172.16.0.1',
    '192.168.1.1',
    '0.0.0.0',
    '2606:4700::1111',
    '::1',
    '::ffff:127.0.0.1',
    '::7f00:1',
    '2002:7f00:1::',
    'fd00::1',
    'fe80::1',
    '64:ff9b:1::a00:1',
    'fec0::1',
  ];

  expect(
    Object.fromEntries(
      addresses.map((address) => [address, isPrivateAddress(address)])
    )
  ).toEqual({
    '0.0.0.0': true,
    '10.0.0.1': true,
    '100.64.0.1': true,
    '127.0.0.1': true,
    '169.254.169.254': true,
    '172.16.0.1': true,
    '192.168.1.1': true,
    '2606:4700::1111': false,
    '64:ff9b:1::a00:1': true,
    '8.8.8.8': false,
    '::1': true,
    '::ffff:127.0.0.1': true,
    '::7f00:1': true,
    '2002:7f00:1::': true,
    'fd00::1': true,
    'fe80::1': true,
    'fec0::1': true,
  });
});

function refused(url: string) {
  return guardedFetch(url, undefined, isPrivateAddress).then(
    () => 'fetched',
    (error: Error) => error.message
  );
}

test('guarded requests reach only addresses the check allows', async () => {
  const server = Bun.serve({
    fetch: async (request) =>
      new Response(`${request.method} ${await request.text()}`, {
        headers: { 'x-foo': 'bar' },
      }),
    hostname: '127.0.0.1',
    port: 0,
  });

  try {
    const allowed = await guardedFetch(
      `http://localhost:${server.port}`,
      { body: 'baz', method: 'POST' },
      () => false
    );

    expect({
      allowed: [
        allowed.status,
        allowed.headers.get('x-foo'),
        await allowed.text(),
      ],
      hostname: await refused(`http://localhost:${server.port}`),
      literal: await refused(`http://127.0.0.1:${server.port}`),
    }).toEqual({
      allowed: [200, 'bar', 'POST baz'],
      hostname: 'Lab can only reach public internet addresses',
      literal: 'Lab can only reach public internet addresses',
    });
  } finally {
    await server.stop(true);
  }
});

async function useLookup(lookup: unknown) {
  await mock.module('node:dns/promises', () => ({ ...dns, lookup }));
}

test('a request can be stopped while its address is looked up', async () => {
  const { lookup } = dns;

  onTestFinished(() => useLookup(lookup));

  await useLookup(() => new Promise(() => undefined));

  const controller = new AbortController();

  const request = guardedFetch(
    'http://foo',
    { signal: controller.signal },
    isPrivateAddress
  );

  controller.abort(new Error('bar'));

  expect(await request.catch((error: Error) => error.message)).toBe('bar');
});

test('answers with an invalid status are refused', async () => {
  const server = Bun.listen({
    hostname: '127.0.0.1',
    port: 0,
    socket: {
      data: (socket) => {
        socket.end('HTTP/1.1 999 Foo\r\nContent-Length: 0\r\n\r\n');
      },
    },
  });

  try {
    const result = await guardedFetch(
      `http://127.0.0.1:${server.port}`,
      undefined,
      () => false
    ).then(
      () => 'fetched',
      (error: Error) => error.message
    );

    expect(result).toEqual('The server answered with an invalid status, 999');
  } finally {
    server.stop(true);
  }
});

test('an answer can be abandoned partway', async () => {
  const server = Bun.listen({
    hostname: '127.0.0.1',
    port: 0,
    socket: {
      data: (socket) => {
        socket.write('HTTP/1.1 200 OK\r\nConnection: close\r\n\r\nfoo');
      },
    },
  });

  try {
    const { body } = await guardedFetch(
      `http://127.0.0.1:${server.port}`,
      undefined,
      () => false
    );

    await body?.cancel();
    await Bun.sleep(10);

    expect(body?.locked).toBe(false);
  } finally {
    server.stop(true);
  }
});

test('compressed answers are read and measured as what they hold', async () => {
  const encoders = {
    br: brotliCompressSync,
    deflate: deflateSync,
    gzip: gzipSync,
  };

  const asked: (string | null)[] = [];

  const server = Bun.serve({
    fetch: async (request) => {
      const encoding = new URL(request.url).pathname.slice(
        1
      ) as keyof typeof encoders;

      asked.push(request.headers.get('accept-encoding'));

      return new Response(encoders[encoding](await request.text()), {
        headers: { 'content-encoding': encoding },
      });
    },
    hostname: '127.0.0.1',
    port: 0,
  });

  onTestFinished(() => server.stop(true));

  const fetchAny = limitResponses((url, init) =>
    guardedFetch(url, init, () => false)
  );

  const read = (path: string, body: string) =>
    fetchAny(new URL(path, server.url), { body, method: 'POST' })
      .then(async (response) => [
        await response.text(),
        response.headers.get('content-encoding'),
      ])
      .catch((error: Error) => error.message);

  expect([
    await read('/br', 'foo'),
    await read('/deflate', 'foo'),
    await read('/gzip', 'foo'),
    await read('/gzip', 'a'.repeat(10_000_001)),
    asked,
  ]).toEqual([
    ['foo', null],
    ['foo', null],
    ['foo', null],
    'The server sent more than 10000000 bytes.',
    ['identity', 'identity', 'identity', 'identity'],
  ]);
});

test('responses past the size limit fail', async () => {
  const server = Bun.serve({
    fetch: (request) =>
      new Response(
        'a'.repeat(
          new URL(request.url).pathname === '/foo' ? 10_000_000 : 10_000_001
        )
      ),
    hostname: '127.0.0.1',
    port: 0,
  });

  const read = (path: string) =>
    limitResponses(fetch)(new URL(path, server.url))
      .then((response) => response.text())
      .then(
        (body) => body.length,
        (error: Error) => error.message
      );

  try {
    expect([await read('/foo'), await read('/bar')]).toEqual([
      10_000_000,
      'The server sent more than 10000000 bytes.',
    ]);
  } finally {
    await server.stop(true);
  }
});
