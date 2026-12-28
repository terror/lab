import { useSyncExternalStore } from 'react';
import { z } from 'zod';

import { appSeed } from './artifact-ids';
import { call, client } from './client';

type Method = (args: unknown, active: boolean) => Promise<unknown>;

function method<T>(
  schema: z.ZodType<T>,
  run: (args: T, active: boolean) => Promise<unknown>
): Method {
  return async (args, active) => run(schema.parse(args), active);
}

const keyed = z.object({ key: z.string() });

type Activity = { asking: number; saved: number };

const idle: Activity = { asking: 0, saved: 0 };

const activities = new Map<string, Activity>();

const watchers = new Set<() => void>();

function report(key: string, change: (activity: Activity) => Activity) {
  activities.set(key, change(activities.get(key) ?? idle));

  for (const watcher of watchers) {
    watcher();
  }
}

function watch(watcher: () => void) {
  watchers.add(watcher);

  return () => {
    watchers.delete(watcher);
  };
}

export function useArtifactActivity(
  conversationId: number | undefined,
  artifactId: string
) {
  const key =
    conversationId === undefined ? '' : appSeed(conversationId, artifactId);

  return useSyncExternalStore(watch, () => activities.get(key) ?? idle);
}

export function previewCalls(calls: ReturnType<typeof artifactCalls>) {
  return async (name: string, args: unknown, active: boolean) =>
    name === 'store.get' ? calls(name, args, active) : undefined;
}

export function artifactCalls(
  conversationId: number,
  artifactId: string,
  reader = false
) {
  const param = { artifactId, id: String(conversationId) };

  const artifact = client.conversations[':id'].artifacts[':artifactId'];

  const seed = appSeed(conversationId, artifactId);

  let saving = Promise.resolve<unknown>(undefined);

  const inOrder = (run: () => Promise<unknown>) => {
    const next = saving.then(run);

    saving = next.catch(() => undefined);

    return next;
  };

  const write = async (run: () => Promise<unknown>) => {
    const result = await inOrder(run);

    report(seed, (activity) => ({ ...activity, saved: activity.saved + 1 }));

    return result;
  };

  const methods = new Map<string, Method>([
    [
      'ask',
      method(z.object({ prompt: z.string() }), async ({ prompt }, active) => {
        if (reader) {
          throw new Error(
            'Only the person who started this chat can ask Lab here.'
          );
        }

        if (!active) {
          throw new Error('lab.ask needs a click or key press in the app.');
        }

        report(seed, (activity) => ({
          ...activity,
          asking: activity.asking + 1,
        }));

        try {
          return (await call(artifact.ask.$post({ json: { prompt }, param })))
            .text;
        } finally {
          report(seed, (activity) => ({
            ...activity,
            asking: activity.asking - 1,
          }));
        }
      }),
    ],
    [
      'store.delete',
      method(keyed, ({ key }) =>
        write(() => call(artifact.state.$delete({ param, query: { key } })))
      ),
    ],
    [
      'store.get',
      method(keyed, ({ key }) =>
        inOrder(
          async () =>
            (await call(artifact.state.$get({ param, query: { key } }))).value
        )
      ),
    ],
    [
      'store.set',
      method(keyed.extend({ value: z.string() }), ({ key, value }) =>
        write(() =>
          call(artifact.state.$put({ json: { value }, param, query: { key } }))
        )
      ),
    ],
  ]);

  return async (name: string, args: unknown, active: boolean) => {
    const run = methods.get(name);

    if (!run) {
      throw new Error(`lab.${name} isn’t available.`);
    }

    return run(args, active);
  };
}
