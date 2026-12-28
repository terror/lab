import { renderHookWithQuery, stubFetch } from '@/test/helpers';
import { expect, test } from 'vitest';

import { useSpeakers } from './speakers';

const foo = { id: 'foo', image: 'qux', name: 'foo' };
const bar = { id: 'bar', image: null, name: 'bar' };
const baz = { id: 'baz', image: null, name: 'baz' };

test('messages from others name who wrote them, and older ones came from the owner', async () => {
  stubFetch(({ pathname }) =>
    Response.json(
      pathname === '/api/auth/get-session'
        ? { session: { id: 'foo' }, user: bar }
        : { owned: false, shared: { owner: foo, people: [bar] } }
    )
  );

  const { result } = await renderHookWithQuery(() => useSpeakers(1));

  await expect
    .poll(() =>
      [undefined, { ...foo, image: null }, bar, baz].map((author) =>
        result.current(author)
      )
    )
    .toEqual([foo, foo, undefined, baz]);
});
