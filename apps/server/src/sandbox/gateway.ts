import type { NetworkMode } from '@lab/harness';
import { assertNever } from '@lab/protocol/assert';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { type Socket, connect, createServer } from 'node:net';

import { isPrivateAddress, resolveAddress } from '../core/addresses';
import type { SandboxComputer } from './provider';
import { downloads } from './vercel';

const HEAD_BYTES = 64_000;

const HEAD_MS = 30_000;

const WEB_PORTS = [80, 443];

type Site = { host: string; port: number };

type Tunnel = Site & { end: () => void; grant: string };

type Computer = {
  approved: Map<string, readonly string[]>;
  networkMode: () => Promise<NetworkMode>;
  tunnels: Set<Tunnel>;
};

type Head = {
  authorization: string | undefined;
  method: string;
  rest: Buffer;
  site: Site;
  text: string;
};

function readHead(client: Socket) {
  const { promise, reject, resolve } = Promise.withResolvers<Buffer>();

  let received = Buffer.alloc(0);

  const add = (chunk: Buffer) => {
    received = Buffer.concat([received, chunk]);

    if (received.includes('\r\n\r\n')) {
      client.pause();
      client.off('data', add);
      resolve(received);
    } else if (received.byteLength > HEAD_BYTES) {
      reject(new Error('Request is too large'));
    }
  };

  client.on('data', add);
  client.once('close', () => reject(new Error('Connection closed')));
  client.setTimeout(HEAD_MS, () => client.destroy());

  return promise;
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

  const kept = headers.filter(
    (header) => !/^(connection|keep-alive|proxy-[a-z-]+):/i.test(header)
  );

  return {
    authorization: headers
      .map((header) => /^proxy-authorization: *basic +(\S+)/i.exec(header)?.[1])
      .find(Boolean),
    method,
    rest: received.subarray(end + 4),
    site: {
      host: url.hostname.replace(/^\[|\]$/g, ''),
      port: Number(url.port) || (tunnel ? 443 : 80),
    },
    text: [
      `${method} ${url.pathname}${url.search} HTTP/1.1`,
      ...kept,
      'Connection: close',
      '\r\n',
    ].join('\r\n'),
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

async function allowed(
  { approved, networkMode }: Computer,
  grant: string,
  { host, port }: Site
) {
  const mode = await networkMode();

  switch (mode) {
    case 'any':
      return true;
    case 'ask':
      return (
        WEB_PORTS.includes(port) &&
        [...downloads, ...(approved.get(grant) ?? [])].includes(host)
      );
    case 'none':
      return false;
    default:
      return assertNever(mode);
  }
}

export function openGateway(secret: string, refused = isPrivateAddress) {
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
      [...computer.tunnels].map(async (tunnel) => {
        if (!(await allowed(computer, tunnel.grant, tunnel))) {
          tunnel.end();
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
      networkMode,
      tunnels: new Set(),
    };

    computers.set(name, computer);

    return computer;
  };

  const serve = async (client: Socket) => {
    const head = parseHead(await readHead(client));

    client.setTimeout(0);

    if (!head) {
      refuse(client, '400 Bad Request', 'Lab can’t pass this request on.');

      return;
    }

    const { method, rest, site, text } = head;

    const access = find(head.authorization);

    if (!access) {
      refuse(client, '407 Proxy Authentication Required', 'Sign in first.');

      return;
    }

    const { computer, grant } = access;

    const tunnel = { ...site, end: () => client.destroy(), grant };

    computer.tunnels.add(tunnel);
    client.once('close', () => computer.tunnels.delete(tunnel));

    if (!(await allowed(computer, grant, site))) {
      refuse(
        client,
        '403 Forbidden',
        `This computer isn’t allowed to reach ${site.host}.`
      );

      return;
    }

    const address = await resolveAddress(site.host, refused).catch(
      (error: Error) => error
    );

    if (address instanceof Error) {
      refuse(client, '502 Bad Gateway', address.message);

      return;
    }

    const server = connect({ host: address, port: site.port });

    client.once('close', () => server.destroy());

    server.once('error', () => {
      if (server.connecting || server.bytesRead === 0) {
        refuse(client, '502 Bad Gateway', `Couldn’t reach ${site.host}.`);
      } else {
        client.destroy();
      }
    });

    server.once('connect', () => {
      if (client.destroyed) {
        server.destroy();

        return;
      }

      if (method === 'CONNECT') {
        client.write('HTTP/1.1 200 Connection Established\r\n\r\n');
      } else {
        server.write(text, 'latin1');
      }

      server.write(rest);

      client.pipe(server);
      server.pipe(client);
    });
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

      if (sites.length > 0) {
        known.approved.set(id, sites);
      }

      const user = `${computer.name}.${id}`;

      return {
        end: async () => {
          if (known.approved.delete(id)) {
            await review(known);
          }
        },
        login: `${user}:${sign(user)}`,
      };
    },
    listener,
    review: (computer: SandboxComputer) => review(know(computer)),
  };
}

export type Gateway = ReturnType<typeof openGateway>;
