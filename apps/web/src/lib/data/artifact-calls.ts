import { createAtom, useSelector } from '@tanstack/react-store';
import { useMemo } from 'react';
import { z } from 'zod';

import { type OnSaved, followSaves } from './app-saves';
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

const written = keyed.extend({ value: z.string() });

const forecast = z.object({
  latitude: z.number(),
  longitude: z.number(),
  units: z.enum(['imperial', 'metric']).default('metric'),
});

const holidays = z.object({
  country: z.string(),
  region: z.string().optional(),
  year: z.number(),
});

const rates = z.object({
  base: z.string(),
  days: z.number().default(0),
  to: z.array(z.string()),
});

const readName = z.enum(['holidays', 'rates', 'store.get', 'weather']);

const writeName = z.enum(['ask', 'store.delete', 'store.set', 'store.swap']);

const methodName = z.enum([...readName.options, ...writeName.options]);

const stubName = z.enum(['store.get', ...writeName.options]);

type Activity = { asking: number; saved: number };

const idle: Activity = { asking: 0, saved: 0 };

const activities = createAtom<ReadonlyMap<string, Activity>>(new Map());

function report(key: string, change: (activity: Activity) => Activity) {
  activities.set((current) =>
    new Map(current).set(key, change(current.get(key) ?? idle))
  );
}

export function useArtifactActivity(
  conversationId: number | undefined,
  artifactId: string
) {
  const key =
    conversationId === undefined ? '' : appSeed(conversationId, artifactId);

  return useSelector(activities, (current) => current.get(key) ?? idle);
}

export function useSaves(
  conversationId: number | undefined,
  artifactId: string
) {
  return useMemo(
    () =>
      conversationId === undefined
        ? undefined
        : (onSaved: OnSaved) =>
            followSaves(conversationId, artifactId, onSaved),
    [artifactId, conversationId]
  );
}

export function previewCalls(calls: ReturnType<typeof artifactCalls>) {
  return async (name: string, args: unknown, active: boolean) =>
    readName.safeParse(name).success ? calls(name, args, active) : undefined;
}

export function testCalls(calls: ReturnType<typeof artifactCalls>) {
  const saved = new Map<string, string>();

  const stubs: Record<z.infer<typeof stubName>, (args: unknown) => unknown> = {
    ask: () => 'This is an answer.',
    'store.delete': (args) => saved.delete(keyed.parse(args).key),
    'store.get': (args) => saved.get(keyed.parse(args).key) ?? null,
    'store.set': (args) => {
      const { key, value } = written.parse(args);

      saved.set(key, value);
    },
    'store.swap': (args) => {
      const { key, value } = written.parse(args);

      saved.set(key, value);

      return { saved: true };
    },
  };

  return async (name: string, args: unknown, active: boolean) => {
    const stub = stubName.safeParse(name).data;

    return stub ? stubs[stub](args) : calls(name, args, active);
  };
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

  const methods: Record<z.infer<typeof methodName>, Method> = {
    ask: method(
      z.object({ prompt: z.string() }),
      async ({ prompt }, active) => {
        if (reader) {
          throw new Error(
            'Only the person who made this app can ask Lab here.'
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
      }
    ),
    holidays: method(holidays, ({ country, region, year }) =>
      call(
        artifact.holidays.$get({
          param,
          query: { country, region, year: String(year) },
        })
      )
    ),
    rates: method(rates, ({ base, days, to }) =>
      call(
        artifact.rates.$get({
          param,
          query: { base, days: String(days), to: to.join() },
        })
      )
    ),
    'store.delete': method(keyed, ({ key }) =>
      write(() => call(artifact.state.$delete({ param, query: { key } })))
    ),
    'store.get': method(keyed, ({ key }) =>
      inOrder(
        async () =>
          (await call(artifact.state.$get({ param, query: { key } }))).value
      )
    ),
    'store.set': method(written, ({ key, value }) =>
      write(() =>
        call(artifact.state.$put({ json: { value }, param, query: { key } }))
      )
    ),
    'store.swap': method(
      keyed.extend({ base: z.string().nullable(), value: z.string() }),
      ({ base, key, value }) =>
        write(() =>
          call(
            artifact.state.$patch({
              json: { base, value },
              param,
              query: { key },
            })
          )
        )
    ),
    weather: method(forecast, ({ latitude, longitude, units }) =>
      call(
        artifact.weather.$get({
          param,
          query: {
            latitude: String(latitude),
            longitude: String(longitude),
            units,
          },
        })
      )
    ),
  };

  return async (name: string, args: unknown, active: boolean) => {
    const known = methodName.safeParse(name).data;

    if (!known) {
      throw new Error(`lab.${name} isn’t available.`);
    }

    return methods[known](args, active);
  };
}
