import { client, call } from '@/lib/data/client';
import { followEvents } from '@/lib/data/event-source';
import { onNative } from '@/lib/native';
import { assertNever } from '@lab/protocol/assert';
import type { MacEvent } from '@lab/protocol/schemas';
import { z } from 'zod';

const CHUNKS = 8;

const requestSchema = z.discriminatedUnion('kind', [
  z.object({ id: z.string(), kind: z.literal('cancel') }),
  z.object({
    glob: z.string().optional(),
    id: z.string(),
    kind: z.literal('search'),
    limit: z.number(),
    path: z.string(),
    pattern: z.string().optional(),
  }),
  z.object({
    id: z.string(),
    kind: z.literal('list'),
    limit: z.number(),
    path: z.string(),
  }),
  z.object({
    id: z.string(),
    kind: z.literal('read'),
    limit: z.number(),
    path: z.string(),
  }),
  z.object({
    command: z.string(),
    id: z.string(),
    kind: z.literal('run'),
    timeoutMs: z.number(),
  }),
  z.object({
    content: z.string(),
    id: z.string(),
    kind: z.literal('write'),
    path: z.string(),
  }),
]);

type Request = z.infer<typeof requestSchema>;

const progressSchema = z.union([
  z.object({ exitCode: z.number(), id: z.string() }),
  z.object({ id: z.string(), output: z.string() }),
]);

const listingSchema = z.object({
  lines: z.array(z.string()),
  more: z.boolean(),
});

const failureSchema = z.object({ message: z.string(), missing: z.boolean() });

type Run = {
  chunks: string[];
  sending: Promise<unknown>;
  started: Promise<unknown>;
};

const requests = client.computer.mac.requests[':id'];

type Reply = Parameters<typeof requests.$post>[0]['json'];

function invoke(command: string, args: Record<string, unknown> = {}) {
  return Promise.resolve(window.labDesktop?.invoke(command, args));
}

function reply(id: string, json: Reply) {
  return call(requests.$post({ json, param: { id } }));
}

async function sendFile(id: string, content: string) {
  const response = await window.fetch(requests.file.$url({ param: { id } }), {
    body: Uint8Array.from(atob(content), (char) => char.charCodeAt(0)),
    method: 'PUT',
  });

  if (!response.ok) {
    throw new Error('Couldn’t send the file.');
  }
}

function failure(error: unknown) {
  return (
    failureSchema.safeParse(error).data ?? {
      message: error instanceof Error ? error.message : String(error),
      missing: false,
    }
  );
}

export function connectMac(device: string, onChange: () => void) {
  const runs = new Map<string, Run>();

  const link: { closed: boolean; unfollow: () => void } = {
    closed: false,
    unfollow: () => {},
  };

  const cancel = async (id: string) => {
    const run = runs.get(id);

    runs.delete(id);

    await run?.started.catch(() => {});
    await invoke('computer_cancel', { id });
  };

  const cancelAll = async () => {
    runs.clear();

    await invoke('computer_cancel');
  };

  const send = (id: string, run: Run, task: () => Promise<unknown>) => {
    run.sending = run.sending.then(() => task()).catch(() => cancel(id));
  };

  const answer = async (request: Request) => {
    const { id, kind } = request;

    switch (kind) {
      case 'cancel':
        await cancel(id);
        break;
      case 'list': {
        const { limit, path } = request;

        await reply(
          id,
          listingSchema.parse(await invoke('computer_list', { limit, path }))
        );
        break;
      }
      case 'read': {
        const { limit, path } = request;

        await sendFile(
          id,
          z.string().parse(await invoke('computer_read', { limit, path }))
        );
        break;
      }
      case 'run': {
        const { command, timeoutMs } = request;

        const started = invoke('computer_run', { command, id, timeoutMs });

        runs.set(id, { chunks: [], sending: Promise.resolve(), started });

        await started;
        break;
      }
      case 'search': {
        const { glob, limit, path, pattern } = request;

        await reply(
          id,
          listingSchema.parse(
            await invoke('computer_search', { glob, limit, path, pattern })
          )
        );
        break;
      }
      case 'write': {
        const { content, path } = request;

        await invoke('computer_write', { content, path });
        await reply(id, { done: true });
        break;
      }
      default:
        assertNever(kind);
    }
  };

  const onRequest = async (data: string) => {
    const request = requestSchema.parse(JSON.parse(data));

    try {
      await answer(request);
    } catch (error) {
      runs.delete(request.id);

      await reply(request.id, { error: failure(error) }).catch(() => {});
    }
  };

  const onProgress = (detail: string) => {
    const progress = progressSchema.parse(JSON.parse(detail));

    const { id } = progress;

    const run = runs.get(id);

    if (!run) {
      return;
    }

    if ('exitCode' in progress) {
      const { exitCode } = progress;

      send(id, run, async () => {
        runs.delete(id);

        await reply(id, { exitCode });
      });

      return;
    }

    run.chunks.push(progress.output);

    send(id, run, async () => {
      const output = run.chunks.splice(0, CHUNKS);

      if (output.length > 0) {
        await reply(id, { output });
      }
    });
  };

  const stop = onNative('lab:computer', onProgress);

  const open = async () => {
    await cancelAll().catch(() => {});

    if (link.closed) {
      return;
    }

    link.unfollow = followEvents<MacEvent>(
      () => client.computer.mac.requests.$url({ query: { device } }),
      { ready: onChange, request: (data) => void onRequest(data) },
      () => {
        void cancelAll().catch(() => {});
        onChange();
      }
    );
  };

  void open();

  return () => {
    link.closed = true;
    link.unfollow();
    stop();
    void cancelAll().catch(() => {});
  };
}
