import { client, call } from '@/lib/data/client';
import { followEvents } from '@/lib/data/event-source';
import { onNative } from '@/lib/native';
import { assertNever } from '@lab/protocol/assert';
import { type MacRequest, macRequestSchema } from '@lab/protocol/mac';
import type { MacEvents } from '@lab/protocol/schemas';
import { z } from 'zod';

const CHUNKS = 8;

const addressSchema = z.object({ id: z.string() });

const progressSchema = z.union([
  z.object({ exitCode: z.number(), id: z.string() }),
  z.object({ id: z.string(), output: z.string() }),
]);

const listingSchema = z.object({
  lines: z.array(z.string()),
  more: z.boolean(),
});

const askingSchema = z.object({ ask: z.boolean() });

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

  const stopped = new Set<string>();

  const link: { closed: boolean; unfollow: () => void } = {
    closed: false,
    unfollow: () => {},
  };

  const cancel = async (id: string) => {
    const run = runs.get(id);

    runs.delete(id);
    stopped.add(id);

    await invoke('computer_cancel', { id });

    if (run) {
      await run.started.catch(() => {});
      await invoke('computer_cancel', { id });
    }
  };

  const cancelAll = async () => {
    const cancelling = [...runs.keys()].map(cancel);

    await Promise.all([...cancelling, invoke('computer_cancel')]);
  };

  const giveUp = async (id: string) => {
    await cancel(id).catch(() => {});

    await reply(id, {
      error: {
        message:
          "The user's Mac couldn't send this command's output, so it may have partly run. Check before running it again.",
        missing: false,
      },
    }).catch(() => {});
  };

  const send = (id: string, run: Run, task: () => Promise<unknown>) => {
    run.sending = run.sending.then(() => task()).catch(() => giveUp(id));
  };

  const change = async (
    id: string,
    command: string,
    args: Record<string, unknown>
  ) => {
    const settings = askingSchema.safeParse(
      await invoke('computer_device')
    ).data;

    if (!settings) {
      throw new Error(
        "Lab on the user's Mac is out of date, so it can't make changes. Ask them to update it."
      );
    }

    if (settings.ask) {
      await reply(id, { asking: true });
    }

    if (stopped.has(id)) {
      throw new Error('Stopped');
    }

    try {
      await invoke(command, { ...args, id });
    } finally {
      if (settings.ask) {
        await reply(id, { asking: false }).catch(() => {});
      }
    }
  };

  const start = (
    id: string,
    command: string,
    args: Record<string, unknown>
  ) => {
    const started = change(id, command, args);

    runs.set(id, { chunks: [], sending: started, started });

    return started;
  };

  const answer = async (request: MacRequest) => {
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

        await start(id, 'computer_run', { command, timeoutMs });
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

        await start(id, 'computer_write', { content, path });

        runs.delete(id);

        await reply(id, { done: true });
        break;
      }
      default:
        assertNever(kind);
    }
  };

  const onRequest = async (message: unknown) => {
    const { id } = addressSchema.parse(message);

    try {
      const request = macRequestSchema.safeParse(message).data;

      if (!request) {
        throw new Error(
          "Lab on the user's Mac is out of date. Ask them to reopen it."
        );
      }

      await answer(request);
    } catch (error) {
      runs.delete(id);

      if (!stopped.has(id)) {
        await reply(id, { error: failure(error) }).catch(() => {});
      }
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

    link.unfollow = followEvents<MacEvents>(
      () =>
        client.computer.mac.requests.$url({
          query: { device, prompts: 'true' },
        }),
      {
        json: { request: (message) => void onRequest(message) },
        text: { ready: onChange },
      },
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
