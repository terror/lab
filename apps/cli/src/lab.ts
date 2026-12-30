import type { AppType } from '@lab/server';
import { DetailedError, hc, parseResponse } from 'hono/client';
import type { ClientResponse } from 'hono/client';
import { z } from 'zod';

const detailSchema = z.object({ data: z.object({ error: z.string() }) });

const ORIGIN = `http://127.0.0.1:${process.env.PORT ?? 3000}`;

export const NOT_RUNNING = 'Couldn’t reach Lab. Check that it’s running.';

type Send = (
  input: string | Request | URL,
  init?: RequestInit
) => Promise<Response>;

export function server() {
  return import('@lab/server/terminal');
}

function connect(cookie: string, send: Send) {
  return hc<AppType>(`${ORIGIN}/api`, { fetch: send, headers: { cookie } });
}

type Session = { api: ReturnType<typeof connect>; end: () => Promise<void> };

export type Lab = {
  api: () => Promise<Session['api']>;
  ask: (label: string, secret?: boolean) => Promise<string>;
  end: () => Promise<void>;
  healthy: () => Promise<boolean>;
  input: () => Promise<string>;
};

export function openLab({
  ask,
  input,
  send = fetch,
}: Pick<Lab, 'ask' | 'input'> & { send?: Send }): Lab {
  let session: Promise<Session> | undefined;

  const start = async (): Promise<Session> => {
    const { terminalSession } = await server();

    const { cookie, end } = await terminalSession();

    return { api: connect(cookie, send), end };
  };

  return {
    api: async () => {
      session ??= start();

      return (await session).api;
    },
    ask,
    end: async () => {
      const opened = await session?.catch(() => undefined);

      await opened?.end();
    },
    healthy: () =>
      send(`${ORIGIN}/api/health`).then(
        ({ ok }) => ok,
        () => false
      ),
    input,
  };
}

export async function call<T extends ClientResponse<unknown>>(
  response: Promise<T>
) {
  try {
    return await parseResponse(response);
  } catch (error) {
    if (!(error instanceof DetailedError)) {
      throw new Error(NOT_RUNNING, { cause: error });
    }

    const { data: detail } = detailSchema.safeParse(error.detail);

    throw new Error(detail?.data.error ?? 'Couldn’t finish that. Try again.', {
      cause: error,
    });
  }
}

export async function chatAddress(id: number | string) {
  const { env } = await server();

  return new URL(`/c/${id}`, env.LAB_ORIGIN).href;
}
