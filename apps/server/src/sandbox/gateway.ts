import type { NetworkMode } from '@lab/harness';
import { assertNever } from '@lab/protocol/assert';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { type Socket, connect, createServer } from 'node:net';
import { connect as secure } from 'node:tls';

import { isPrivateAddress, resolveAddress } from '../core/addresses';
import type { SandboxComputer } from './provider';
import { isWhole, readServerName } from './server-name';

const HEAD_BYTES = 64_000;

const HEAD_MS = 30_000;

const CONNECT_MS = 30_000;

const downloads = [
  'codeload.github.com',
  'files.pythonhosted.org',
  'index.crates.io',
  'nodejs.org',
  'npm.jsr.io',
  'objects.githubusercontent.com',
  'pypi.org',
  'raw.githubusercontent.com',
  'release-assets.githubusercontent.com',
  'static.crates.io',
];

const mirrors = ['github.com', 'registry.npmjs.org'];

const CLONE = /^\/[^/]+\/[^/]+\/git-upload-pack$/;

const access = { downloads: 1, full: 3, named: 2, none: 0 };

export type Site = { host: string; port: number; tls: boolean };

type Ask = Site & { grant: string; tunnel: boolean };

type Connection = Ask & { end: () => void; level: number };

type Computer = {
  approved: Map<string, readonly string[]>;
  connections: Set<Connection>;
  networkMode: () => Promise<NetworkMode>;
  refused: Map<string, Set<string>>;
};

type Head = {
  authorization: string | undefined;
  download: boolean;
  rest: Buffer;
  site: Site & { tunnel: boolean };
  text: string;
  upload: boolean;
};

function receive(
  client: Socket,
  received: Buffer,
  complete: (received: Buffer) => boolean
) {
  const { promise, reject, resolve } = Promise.withResolvers<Buffer>();

  const add = (chunk: Buffer) => {
    received = Buffer.concat([received, chunk]);

    if (complete(received)) {
      client.pause();
      client.off('data', add);
      client.setTimeout(0);
      resolve(received);
    } else if (received.byteLength > HEAD_BYTES) {
      reject(new Error('Request is too large'));
    }
  };

  client.on('data', add);
  client.once('close', () => reject(new Error('Connection closed')));
  client.setTimeout(HEAD_MS, () => client.destroy());

  add(Buffer.alloc(0));

  if (!complete(received)) {
    client.resume();
  }

  return promise;
}

function readHead(client: Socket) {
  return receive(client, Buffer.alloc(0), (received) =>
    received.includes('\r\n\r\n')
  );
}

function parseHead(received: Buffer): Head | undefined {
  const end = received.indexOf('\r\n\r\n');

  const [first = '', ...headers] = received
    .toString('latin1', 0, end)
    .split('\r\n');

  const [, method, target] = /^([A-Z]+) (\S+) HTTP\/1\.[01]$/.exec(first) ?? [];

  if (!method || !target) {
    return undefined;
  }

  const tunnel = method === 'CONNECT';

  const url = URL.parse(tunnel ? `https://${target}` : target);

  if (!url || (!tunnel && url.protocol !== 'http:')) {
    return undefined;
  }

  const host = url.hostname.replace(/^\[|\]$/g, '');

  const port = Number(url.port) || (tunnel ? 443 : 80);

  const tls = !tunnel && port === 80 && mirrors.includes(host);

  const kept = headers.filter(
    (header) => !/^(connection|host|keep-alive|proxy-[a-z-]+):/i.test(header)
  );

  const reading = method === 'GET' || method === 'HEAD';

  return {
    authorization: headers
      .map((header) => /^proxy-authorization: *basic +(\S+)/i.exec(header)?.[1])
      .find(Boolean),
    download:
      reading ||
      (method === 'POST' &&
        host === 'github.com' &&
        CLONE.test(url.pathname) &&
        !url.search),
    rest: received.subarray(end + 4),
    site: { host, port: tls ? 443 : port, tls, tunnel },
    text: [
      `${method} ${url.pathname}${url.search} HTTP/1.1`,
      `Host: ${url.host}`,
      ...kept,
      'Connection: close',
      '\r\n',
    ].join('\r\n'),
    upload: !reading,
  };
}

function refuse(client: Socket, status: string, message: string) {
  const body = `${message}\n`;

  client.end(
    [
      `HTTP/1.1 ${status}`,
      'Connection: close',
      `Content-Length: ${Buffer.byteLength(body)}`,
      'Content-Type: text/plain; charset=utf-8',
      'Proxy-Authenticate: Basic realm="Lab"',
      '',
      body,
    ].join('\r\n')
  );
}

async function levelFor(
  { approved, networkMode }: Computer,
  { grant, host, port, tls, tunnel }: Ask
) {
  const mode = await networkMode();

  switch (mode) {
    case 'any':
      return access.full;
    case 'ask':
      if (approved.get(grant)?.includes(host) && [80, 443].includes(port)) {
        return tunnel ? access.named : access.full;
      }

      if (tunnel) {
        return downloads.includes(host) && port === 443
          ? access.named
          : access.none;
      }

      return tls ? access.downloads : access.none;
    case 'none':
      return access.none;
    default:
      return assertNever(mode);
  }
}

export function open(
  address: string,
  { host, port, tls }: Site,
  timeoutMs = CONNECT_MS
) {
  const { promise, reject, resolve } = Promise.withResolvers<Socket>();

  const socket: Socket = tls
    ? secure({ host: address, port, servername: host }, () => resolve(socket))
    : connect({ host: address, port }, () => resolve(socket));

  const fail = () => {
    reject(new Error(`Couldn’t reach ${host}.`));
    socket.destroy();
  };

  const timer = setTimeout(fail, timeoutMs);

  socket.once('error', fail);

  return promise.finally(() => clearTimeout(timer));
}

async function dial(site: Site) {
  return open(await resolveAddress(site.host, isPrivateAddress), site);
}

export function openGateway(secret: string, reach = dial) {
  const computers = new Map<string, Computer>();

  const sign = (user: string) =>
    createHmac('sha256', secret).update(user).digest('hex');

  const find = (authorization = '') => {
    const [user = '', given = ''] = Buffer.from(authorization, 'base64')
      .toString('utf8')
      .split(':');

    const expected = Buffer.from(sign(user));

    const signature = Buffer.from(given);

    if (
      signature.byteLength !== expected.byteLength ||
      !timingSafeEqual(signature, expected)
    ) {
      return undefined;
    }

    const [name = '', grant = ''] = user.split('.');

    const computer = computers.get(name);

    return computer && { computer, grant };
  };

  const review = async (computer: Computer) => {
    await Promise.all(
      [...computer.connections].map(async (connection) => {
        if ((await levelFor(computer, connection)) < connection.level) {
          connection.end();
        }
      })
    );
  };

  const know = ({ name, networkMode }: SandboxComputer) => {
    const known = computers.get(name);

    if (known) {
      return known;
    }

    const computer: Computer = {
      approved: new Map(),
      connections: new Set(),
      networkMode,
      refused: new Map(),
    };

    computers.set(name, computer);

    return computer;
  };

  const serve = async (client: Socket) => {
    const head = parseHead(await readHead(client));

    if (!head) {
      refuse(client, '400 Bad Request', 'Lab can’t pass this request on.');

      return;
    }

    const { download, rest, site, text, upload } = head;

    const person = find(head.authorization);

    if (!person) {
      refuse(client, '407 Proxy Authentication Required', 'Sign in first.');

      return;
    }

    const { computer, grant } = person;

    const asked = { ...site, grant };

    const connection = {
      ...asked,
      end: () => client.destroy(),
      level: access.none,
    };

    computer.connections.add(connection);
    client.once('close', () => computer.connections.delete(connection));

    connection.level = await levelFor(computer, asked);

    const { level } = connection;

    if (level === access.none || (level === access.downloads && !download)) {
      computer.refused.get(grant)?.add(site.host);

      refuse(
        client,
        '403 Forbidden',
        level === access.none
          ? `This computer isn’t allowed to reach ${site.host}.`
          : `This computer can only download from ${site.host}.`
      );

      return;
    }

    const server = await reach(site).catch((error: Error) => error);

    if (server instanceof Error) {
      refuse(client, '502 Bad Gateway', server.message);

      return;
    }

    server.once('close', () => client.end());
    server.once('error', () => client.destroy());

    client.once('close', () => server.destroy());

    if (client.destroyed) {
      server.destroy();

      return;
    }

    if (site.tunnel) {
      client.write('HTTP/1.1 200 Connection Established\r\n\r\n');
    } else {
      server.write(text, 'latin1');
    }

    const first =
      level === access.named ? await receive(client, rest, isWhole) : rest;

    if (level === access.named && readServerName(first) !== site.host) {
      client.destroy();

      return;
    }

    if (site.tunnel || upload) {
      server.write(first);
      client.pipe(server);
    } else {
      client.resume();
    }

    server.pipe(client);
  };

  const listener = createServer((client) => {
    client.on('error', () => client.destroy());

    void serve(client).catch(() => client.destroy());
  });

  return {
    grant: (
      computer: SandboxComputer,
      id: string,
      sites: readonly string[]
    ) => {
      const known = know(computer);

      const refused = new Set<string>();

      known.refused.set(id, refused);

      if (sites.length > 0) {
        known.approved.set(id, sites);
      }

      const user = `${computer.name}.${id}`;

      return {
        end: async () => {
          known.refused.delete(id);

          if (known.approved.delete(id)) {
            await review(known);
          }

          return [...refused];
        },
        login: `${user}:${sign(user)}`,
      };
    },
    listener,
    review: (computer: SandboxComputer) => review(know(computer)),
  };
}

export type Gateway = ReturnType<typeof openGateway>;
