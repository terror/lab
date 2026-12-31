import { templates } from '@lab/harness';
import { z } from 'zod';

import { harnessClosed } from '../core/harness';
import { report } from '../core/report';
import type { Gateway } from './gateway';
import type { SandboxProvider } from './provider';

const HERE = 'localhost,127.0.0.1,::1';

const RELAY = '127.0.0.1:3128';

const GITHUB = 'url.http://github.com/.insteadOf';

const list = new Intl.ListFormat('en');

const inspected = z.object({
  computer: z
    .object({ createdAt: z.string(), running: z.boolean() })
    .nullable(),
});

const started = z.object({ id: z.string() });

const event = z.object({
  exitCode: z.number().optional(),
  output: z.string().optional(),
});

type Request = {
  body?: Uint8Array<ArrayBuffer> | string;
  query?: Record<string, string>;
  signal?: AbortSignal;
};

async function* linesOf(body: ReadableStream<Uint8Array>) {
  const decoder = new TextDecoder();

  let pending = '';

  for await (const chunk of body) {
    const lines = (pending + decoder.decode(chunk, { stream: true })).split(
      '\n'
    );

    pending = lines.pop() ?? '';

    yield* lines;
  }
}

function proxied(proxy: string) {
  return {
    GIT_CONFIG_COUNT: '2',
    GIT_CONFIG_KEY_0: GITHUB,
    GIT_CONFIG_KEY_1: GITHUB,
    GIT_CONFIG_VALUE_0: 'https://github.com/',
    GIT_CONFIG_VALUE_1: 'git@github.com:',
    HTTPS_PROXY: proxy,
    HTTP_PROXY: proxy,
    NPM_CONFIG_AUDIT: 'false',
    NPM_CONFIG_REGISTRY: 'http://registry.npmjs.org/',
    NODE_USE_ENV_PROXY: '1',
    NO_PROXY: HERE,
    http_proxy: proxy,
    https_proxy: proxy,
    no_proxy: HERE,
  };
}

function refusal(refused: string[]) {
  const names = list.format(refused);

  return `\n[Lab stopped this command from reaching ${names}. If it can’t do without, run it again with ${names} in sites, and the user is asked first.]\n`;
}

export function local({
  gateway,
  relay = RELAY,
  unix,
}: {
  gateway: Gateway;
  relay?: string;
  unix: string;
}): SandboxProvider {
  const ask = async (
    method: string,
    path: string,
    { body, query, signal }: Request = {}
  ) => {
    const url = new URL(`http://computer/computers/${path}`);

    url.search = new URLSearchParams(query).toString();

    const response = await fetch(url, {
      body,
      headers:
        typeof body === 'string' ? { 'content-type': 'application/json' } : {},
      method,
      signal,
      unix,
    }).catch((error: unknown) => {
      signal?.throwIfAborted();

      throw new Error('Couldn’t reach the computer. Check that it’s running.', {
        cause: error,
      });
    });

    if (!response.ok && response.status !== 404) {
      throw new Error(
        (await response.text()) || 'The computer couldn’t do that.'
      );
    }

    return response;
  };

  const follow = async (
    path: string,
    onOutput: (chunk: string) => void,
    signal: AbortSignal
  ) => {
    try {
      const { body, ok } = await ask('GET', path, { signal });

      if (ok && body) {
        for await (const line of linesOf(body)) {
          const { exitCode, output } = event.parse(JSON.parse(line));

          if (output) {
            onOutput(output);
          }

          if (exitCode !== undefined) {
            return { exitCode };
          }
        }
      }
    } catch (error) {
      signal.throwIfAborted();
      report(error);
    }

    throw new Error(templates.restarted);
  };

  return {
    destroy: async (computer) => {
      await ask('DELETE', computer);
    },
    inspect: async (name) => {
      const response = await ask('GET', name);

      const { computer } = inspected.parse(await response.json());

      return computer
        ? {
            createdAt: computer.createdAt,
            state: computer.running ? 'running' : 'stopped',
          }
        : undefined;
    },
    label: 'This server',
    local: true,
    network: (computer) => gateway.review(computer),
    read: async ({ name }, path, limit) => {
      const response = await ask('GET', `${name}/file`, {
        query: { limit: String(limit), path },
      });

      return response.ok
        ? new Uint8Array(await response.arrayBuffer())
        : undefined;
    },
    remove: async (computer, path) => {
      await ask('DELETE', `${computer}/file`, { query: { path } });
    },
    run: async (
      computer,
      {
        command,
        cwd,
        onOutput,
        onStart,
        running,
        signal,
        sites = [],
        timeoutMs,
      }
    ) => {
      signal?.throwIfAborted();

      const group = running?.group ?? crypto.randomUUID();

      const { end, login } = gateway.grant(computer, group, sites);

      const start = async () => {
        const startedAt = Date.now();

        const response = await ask('POST', `${computer.name}/commands`, {
          body: JSON.stringify({
            command,
            cwd,
            env: proxied(`http://${login}@${relay}`),
            timeoutMs,
          }),
        });

        const { id } = started.parse(await response.json());

        await onStart?.({ group, id, startedAt }).catch(report);

        return id;
      };

      const finish = async () => {
        const refused = await end();

        if (refused.length > 0 && (await computer.networkMode()) === 'ask') {
          onOutput(refusal(refused));
        }
      };

      const connection = new AbortController();

      try {
        const path = `${computer.name}/commands/${running?.id ?? (await start())}`;

        const stop = async () => {
          if (!(await harnessClosed())) {
            await ask('DELETE', path).catch(report);
          }

          connection.abort(signal?.reason);
        };

        if (signal?.aborted) {
          await stop();
        }

        signal?.addEventListener('abort', () => void stop(), {
          once: true,
          signal: connection.signal,
        });

        const result = await follow(path, onOutput, connection.signal);

        signal?.throwIfAborted();

        return result;
      } finally {
        connection.abort();

        if (!(signal?.aborted && (await harnessClosed()))) {
          await finish();
        }
      }
    },
    stop: async (computer) => {
      await ask('POST', `${computer}/stop`);
    },
    write: async ({ name }, path, content) => {
      await ask('PUT', `${name}/file`, {
        body: new Uint8Array(content),
        query: { path },
      });
    },
  };
}
