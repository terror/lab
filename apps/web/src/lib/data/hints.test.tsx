import {
  type Preferences,
  preferencesQueryOptions,
} from '@/lib/data/preferences';
import { renderHookWithQuery, stubFetch } from '@/test/helpers';
import { defaultPreferences } from '@lab/protocol/preferences';
import { QueryClient } from '@tanstack/react-query';
import { act } from 'react';
import { afterEach, expect, test } from 'vitest';

import { resetHints, useHint, useSeen } from './hints';

afterEach(resetHints);

function useScene(eligible = true) {
  const baz = useHint('baz', eligible);
  const foo = useHint('foo', eligible);
  const bar = useHint('bar', true);
  const qux = useHint('qux', true);

  return {
    retire: foo.retire,
    shown: [baz.show, foo.show, bar.show, qux.show],
  };
}

test('a hint shows once the account confirms it is new, one a session', async () => {
  const client = new QueryClient();

  const server = {
    ...defaultPreferences,
    hints: ['bar', 'baz'],
  };

  client.setQueryData(preferencesQueryOptions.queryKey, {
    ...server,
    hints: ['bar'],
  });

  const claimed: unknown[] = [];

  stubFetch((_, init) => {
    if (typeof init?.body !== 'string') {
      return Response.json({ preferences: server });
    }

    const { id } = JSON.parse(init.body);

    const fresh = !server.hints.includes(id);

    claimed.push([id, fresh]);

    server.hints = fresh ? [...server.hints, id] : server.hints;

    return Response.json({ fresh, preferences: server });
  });

  const { result, unmount } = await renderHookWithQuery(
    () => useScene(),
    client
  );

  await expect
    .poll(() => result.current.shown)
    .toEqual([false, true, false, false]);

  await unmount();

  const elsewhere = await renderHookWithQuery(() => useScene(false), client);

  const ineligible = elsewhere.result.current.shown;

  await elsewhere.unmount();

  const again = await renderHookWithQuery(() => useScene(), client);

  const remounted = again.result.current.shown;

  act(() => again.result.current.retire());

  expect({
    claimed,
    ineligible,
    remounted,
    retired: again.result.current.shown,
  }).toEqual({
    claimed: [
      ['baz', false],
      ['foo', true],
    ],
    ineligible: [false, false, false, false],
    remounted: [false, true, false, false],
    retired: [false, false, false, false],
  });
});

test('a claim the full ledger refuses spends the session instead of retrying', async () => {
  const client = new QueryClient();

  client.setQueryData(preferencesQueryOptions.queryKey, defaultPreferences);

  const fetch = stubFetch(() =>
    Response.json({ fresh: false, preferences: defaultPreferences })
  );

  const { result } = await renderHookWithQuery(
    () => [useHint('foo', true).show, useHint('bar', true).show],
    client
  );

  await expect.poll(() => fetch.mock.calls.length).toBe(1);

  await new Promise((resolve) => setTimeout(resolve, 100));

  expect([fetch.mock.calls.length, result.current]).toEqual([
    1,
    [false, false],
  ]);
});

function answer(hints: string[]) {
  return Response.json({
    fresh: true,
    preferences: { ...defaultPreferences, hints },
  });
}

test('an answer about a hint keeps the settings changed since it was asked', async () => {
  const client = new QueryClient();

  const { queryKey } = preferencesQueryOptions;

  client.setQueryData(queryKey, defaultPreferences);

  const answers = [
    Promise.withResolvers<Response>(),
    Promise.withResolvers<Response>(),
  ];

  const [claimed, seen] = answers;

  const fetch = stubFetch(
    () => answers[fetch.mock.calls.length - 1]?.promise ?? Response.error()
  );

  await renderHookWithQuery(() => {
    useHint('foo', true);
    useSeen('bar', true);
  }, client);

  await expect.poll(() => fetch.mock.calls.length).toBe(2);

  const changed: Preferences = { ...defaultPreferences, theme: 'dark' };

  client.setQueryData(queryKey, changed);

  claimed?.resolve(answer(['foo']));

  await expect
    .poll(() => client.getQueryData(queryKey))
    .toEqual({ ...changed, hints: ['foo'] });

  seen?.resolve(answer(['foo', 'bar']));

  await expect
    .poll(() => client.getQueryData(queryKey))
    .toEqual({ ...changed, hints: ['foo', 'bar'] });
});
