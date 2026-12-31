import { expect, onTestFinished, test } from 'bun:test';
import { once } from 'node:events';
import { type AddressInfo, type Socket, createServer } from 'node:net';

import { open } from './gateway';

test('a site that never finishes connecting is given up on', async () => {
  const server = createServer();

  const connected = once(server, 'connection');

  server.listen(0, '127.0.0.1');

  onTestFinished(() => void server.close());

  await once(server, 'listening');

  const { port } = server.address() as AddressInfo;

  const opening = open('127.0.0.1', { host: 'foo.com', port, tls: true }, 50);

  const [socket] = (await connected) as [Socket];

  const closed = once(socket.resume(), 'close');

  expect(await opening.catch((error: unknown) => error)).toEqual(
    new Error('Couldn’t reach foo.com.')
  );

  await closed;
});
