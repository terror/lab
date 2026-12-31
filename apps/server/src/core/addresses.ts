import { lookup } from 'node:dns/promises';
import http from 'node:http';
import https from 'node:https';
import { BlockList, isIP } from 'node:net';
import { Readable, pipeline } from 'node:stream';
import web from 'node:stream/web';
import { createBrotliDecompress, createGunzip, createInflate } from 'node:zlib';

import { unlessStopped } from './requests';

const blocked = new BlockList();

for (const [network, prefix] of [
  ['0.0.0.0', 8],
  ['10.0.0.0', 8],
  ['100.64.0.0', 10],
  ['127.0.0.0', 8],
  ['169.254.0.0', 16],
  ['172.16.0.0', 12],
  ['192.0.0.0', 24],
  ['192.168.0.0', 16],
  ['198.18.0.0', 15],
  ['224.0.0.0', 4],
  ['240.0.0.0', 4],
] as const) {
  blocked.addSubnet(network, prefix, 'ipv4');
}

for (const [network, prefix] of [
  ['::', 96],
  ['2002::', 16],
  ['64:ff9b::', 96],
  ['64:ff9b:1::', 48],
  ['fc00::', 7],
  ['fe80::', 10],
  ['fec0::', 10],
  ['ff00::', 8],
] as const) {
  blocked.addSubnet(network, prefix, 'ipv6');
}

const MAPPED = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i;

export function isPrivateAddress(address: string) {
  const mapped = MAPPED.exec(address)?.[1];

  if (mapped) {
    return blocked.check(mapped, 'ipv4');
  }

  return blocked.check(address, isIP(address) === 6 ? 'ipv6' : 'ipv4');
}

const linkLocal = new BlockList();

linkLocal.addSubnet('169.254.0.0', 16, 'ipv4');
linkLocal.addSubnet('fe80::', 10, 'ipv6');

export function isLinkLocal(address: string) {
  const mapped = MAPPED.exec(address)?.[1];

  return linkLocal.check(
    mapped ?? address,
    !mapped && isIP(address) === 6 ? 'ipv6' : 'ipv4'
  );
}

export async function checkPublicUrl(url: URL) {
  await resolveAddress(url.hostname.replace(/^\[|\]$/g, ''), isPrivateAddress);
}

type Check = (address: string) => boolean;

export class PrivateAddressError extends Error {
  constructor() {
    super('Lab can only reach public internet addresses');
  }
}

function find(host: string) {
  return lookup(host, { all: true }).catch(() => {
    throw new Error(`Couldn’t find ${host}`);
  });
}

export async function resolveAddress(
  host: string,
  refuse: Check,
  signal?: AbortSignal | null
) {
  const addresses = isIP(host)
    ? [host]
    : (await unlessStopped(find(host), signal))
        .toSorted((a, b) => a.family - b.family)
        .map(({ address }) => address);

  const [first] = addresses;

  if (!first || addresses.some(refuse)) {
    throw new PrivateAddressError();
  }

  return first;
}

const NULL_BODY = new Set([204, 205, 304]);

const decoders = new Map([
  ['br', createBrotliDecompress],
  ['deflate', createInflate],
  ['gzip', createGunzip],
  ['x-gzip', createGunzip],
]);

const RESPONSE_LIMIT = 10_000_000;

export type Fetch = (
  url: string | URL,
  init?: RequestInit
) => Promise<Response>;

export function limitResponses(fetcher: Fetch): Fetch {
  return async (url, init) => {
    const response = await fetcher(url, init);

    if (!response.body) {
      return response;
    }

    let received = 0;

    const limited = new TransformStream<Uint8Array, Uint8Array>({
      transform: (chunk, controller) => {
        received += chunk.byteLength;

        if (received > RESPONSE_LIMIT) {
          controller.error(
            new Error(`The server sent more than ${RESPONSE_LIMIT} bytes.`)
          );

          return;
        }

        controller.enqueue(chunk);
      },
    });

    return new Response(response.body.pipeThrough(limited), response);
  };
}

function contentOf(response: http.IncomingMessage) {
  const encoding = response.headers['content-encoding']?.toLowerCase() ?? '';

  const decoder = decoders.get(encoding)?.();

  if (!decoder) {
    return Readable.toWeb(response) as unknown as ReadableStream<Uint8Array>;
  }

  delete response.headers['content-encoding'];
  delete response.headers['content-length'];

  return web.ReadableStream.from(
    pipeline(response, decoder, () => undefined)
  ) as unknown as ReadableStream<Uint8Array>;
}

export async function guardedFetch(
  url: string | URL,
  init: RequestInit | undefined,
  refuse: Check
) {
  const target = new URL(url);

  const host = target.hostname.replace(/^\[|\]$/g, '');

  const address = await resolveAddress(host, refuse, init?.signal);

  const request = new Request(target.href, init);

  const body = request.body
    ? Buffer.from(await request.arrayBuffer())
    : undefined;

  return new Promise<Response>((resolve, reject) => {
    const outgoing = (target.protocol === 'https:' ? https : http).request(
      {
        headers: {
          'accept-encoding': 'identity',
          ...Object.fromEntries(request.headers),
          host: target.host,
        },
        host: address,
        method: request.method,
        path: `${target.pathname}${target.search}`,
        port: target.port || (target.protocol === 'https:' ? 443 : 80),
        protocol: target.protocol,
        servername: isIP(host) ? undefined : host,
        signal: init?.signal ?? undefined,
      },
      (response) => {
        const status = response.statusCode ?? 502;

        if (status < 200 || status > 599) {
          response.destroy();
          reject(
            new Error(`The server answered with an invalid status, ${status}`)
          );

          return;
        }

        const stream = NULL_BODY.has(status) ? null : contentOf(response);

        const headers = Object.entries(response.headers).flatMap(
          ([name, value]) =>
            [value ?? []].flat().map((item): [string, string] => [name, item])
        );

        resolve(
          new Response(stream, {
            headers,
            status,
            statusText: response.statusMessage,
          })
        );
      }
    );

    outgoing.on('error', reject);
    outgoing.end(body);
  });
}

export function publicFetch(url: string | URL, init?: RequestInit) {
  return guardedFetch(url, init, isPrivateAddress);
}
