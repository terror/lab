import { type Mac, userDocs } from '@lab/harness';
import type { MacRequest } from '@lab/protocol/mac';
import { z } from 'zod';

import { readUserDoc } from '../core/user-docs';
import type { SandboxProvider } from './provider';

const ANSWER_MS = 60_000;

const EXIT_MS = 10_000;

const SLOWEST_BYTES_PER_MS = 200;

export const patience = { ms: 10_000 };

export const macReply = z.union([
  z.object({ asking: z.boolean() }),
  z.object({ output: z.array(z.base64()) }),
  z.object({
    error: z.object({ message: z.string(), missing: z.boolean() }),
  }),
  z.object({ exitCode: z.int() }),
  z.object({ lines: z.array(z.string()), more: z.boolean() }),
  z.object({ done: z.literal(true) }),
]);

type MacReply = z.infer<typeof macReply>;

type Listing = { lines: string[]; more: boolean };

type Unaddressed<T> = T extends unknown ? Omit<T, 'id'> : never;

type Work = Unaddressed<Exclude<MacRequest, { kind: 'cancel' }>>;

export type SearchOptions = Omit<Extract<Work, { kind: 'search' }>, 'kind'>;

type Result =
  | Exclude<
      MacReply,
      { asking: unknown } | { error: unknown } | { output: unknown }
    >
  | { content: Uint8Array }
  | { missing: true };

export type MacChange = {
  onAsking?: (asking: boolean) => void;
  signal?: AbortSignal;
};

type Pending = {
  onAsking: (asking: boolean) => void;
  onOutput: (chunk: Uint8Array) => void;
  reject: (error: Error) => void;
  resolve: (result: Result) => void;
};

type Link = {
  close: () => void;
  device: string;
  pending: Map<string, Pending>;
  send: (request: MacRequest) => void;
};

const links = new Map<string, Link>();

export async function macOf(ownerId: string) {
  return (await readUserDoc(userDocs.computer, ownerId))?.mac;
}

export function macConnected(ownerId: string, { id }: Mac) {
  return links.get(ownerId)?.device === id;
}

export function openMacLink(
  ownerId: string,
  { close, device, send }: Pick<Link, 'close' | 'device' | 'send'>
) {
  disconnectMac(ownerId);

  const link: Link = { close, device, pending: new Map(), send };

  links.set(ownerId, link);

  return () => {
    if (links.get(ownerId) === link) {
      links.delete(ownerId);
    }

    for (const { reject } of link.pending.values()) {
      reject(
        new Error(
          "The user's Mac disconnected before this finished, so it may have partly run. Check before running it again."
        )
      );
    }
  };
}

export function disconnectMac(ownerId: string) {
  links.get(ownerId)?.close();
  links.delete(ownerId);
}

function settle(
  { onAsking, onOutput, reject, resolve }: Pending,
  reply: MacReply
) {
  if ('asking' in reply) {
    onAsking(reply.asking);

    return;
  }

  if ('output' in reply) {
    for (const chunk of reply.output) {
      onOutput(Buffer.from(chunk, 'base64'));
    }

    return;
  }

  if (!('error' in reply)) {
    resolve(reply);
  } else if (reply.error.missing) {
    resolve({ missing: true });
  } else {
    reject(new Error(reply.error.message));
  }
}

export function answerMac(ownerId: string, id: string, reply: MacReply) {
  const pending = links.get(ownerId)?.pending.get(id);

  if (pending) {
    settle(pending, reply);
  }

  return pending !== undefined;
}

export function answerMacFile(
  ownerId: string,
  id: string,
  content: Uint8Array
) {
  const pending = links.get(ownerId)?.pending.get(id);

  pending?.resolve({ content });

  return pending !== undefined;
}

export async function reachMac(
  ownerId: string,
  mac: Mac,
  signal: AbortSignal | undefined
) {
  const deadline = Date.now() + patience.ms;

  while (true) {
    signal?.throwIfAborted();

    const link = links.get(ownerId);

    if (link?.device === mac.id) {
      return link;
    }

    if (Date.now() >= deadline) {
      throw new Error(
        `The user's Mac, ${mac.name}, isn't connected. Ask them to open Lab on it.`
      );
    }

    await Bun.sleep(100);
  }
}

async function ask(
  ownerId: string,
  mac: Mac,
  work: Work,
  {
    onAsking,
    onOutput = () => {},
    signal,
    timeoutMs = ANSWER_MS,
  }: MacChange & {
    onOutput?: (chunk: Uint8Array) => void;
    timeoutMs?: number;
  } = {}
) {
  const link = await reachMac(ownerId, mac, signal);

  const id = crypto.randomUUID();

  const { promise, reject, resolve } = Promise.withResolvers<Result>();

  const finished = new AbortController();

  const giveUp = (reason: unknown) => {
    link.send({ id, kind: 'cancel' });
    reject(reason);
  };

  signal?.addEventListener('abort', () => giveUp(signal.reason), {
    once: true,
    signal: finished.signal,
  });

  const wait = () =>
    setTimeout(
      () => giveUp(new Error("The user's Mac took too long to answer.")),
      timeoutMs
    );

  let timer = wait();

  link.pending.set(id, {
    onAsking: (asking) => {
      clearTimeout(timer);

      if (!asking) {
        timer = wait();
      }

      onAsking?.(asking);
    },
    onOutput,
    reject,
    resolve,
  });

  try {
    link.send({ id, ...work });

    return await promise;
  } finally {
    clearTimeout(timer);
    finished.abort();
    link.pending.delete(id);
  }
}

function transferMs(bytes: number) {
  return ANSWER_MS + bytes / SLOWEST_BYTES_PER_MS;
}

function unexpected(): never {
  throw new Error("The user's Mac gave an answer Lab didn't expect.");
}

function listing(result: Result): Listing {
  return 'lines' in result ? result : unexpected();
}

export function macTools(ownerId: string, mac: Mac, change?: MacChange) {
  return {
    list: async (path: string, limit: number) =>
      listing(
        await ask(
          ownerId,
          mac,
          { kind: 'list', limit, path },
          { signal: change?.signal }
        )
      ),
    provider: {
      read: async (_computer, path, limit) => {
        const result = await ask(
          ownerId,
          mac,
          { kind: 'read', limit, path },
          { signal: change?.signal, timeoutMs: transferMs(limit) }
        );

        if ('missing' in result) {
          return undefined;
        }

        return 'content' in result ? result.content : unexpected();
      },
      run: async (_computer, { command, onOutput, signal, timeoutMs }) => {
        const decoder = new TextDecoder();

        const result = await ask(
          ownerId,
          mac,
          { command, kind: 'run', timeoutMs },
          {
            onAsking: change?.onAsking,
            onOutput: (chunk) =>
              onOutput(decoder.decode(chunk, { stream: true })),
            signal,
            timeoutMs: timeoutMs + EXIT_MS,
          }
        );

        return 'exitCode' in result ? result : unexpected();
      },
      write: async (_computer, path, content) => {
        const result = await ask(
          ownerId,
          mac,
          {
            content: Buffer.from(content).toString('base64'),
            kind: 'write',
            path,
          },
          { ...change, timeoutMs: transferMs(content.byteLength) }
        );

        if (!('done' in result)) {
          unexpected();
        }
      },
    } satisfies Pick<SandboxProvider, 'read' | 'run' | 'write'>,
    search: async (options: SearchOptions) =>
      listing(
        await ask(
          ownerId,
          mac,
          { kind: 'search', ...options },
          { signal: change?.signal }
        )
      ),
  };
}
