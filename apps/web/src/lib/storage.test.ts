import { expect, test, vi } from 'vitest';
import { renderHook } from 'vitest-browser-react';
import { z } from 'zod';

import {
  clearStored,
  keepInMemory,
  keepStored,
  readStored,
  removeStored,
  setStorageUser,
  useUnsent,
  writeStored,
} from './storage';

const readBar = () => readStored('bar', z.string(), '');

test('one user never reads what another user kept in this browser', () => {
  setStorageUser('foo');
  writeStored('draft:new', 'bar');

  setStorageUser('baz');

  expect(readStored('draft:new', z.string(), '')).toBe('');
});

test('what one user has not sent is never shown to another or kept after signing out', async () => {
  const { result, rerender } = await renderHook(() =>
    useUnsent({ empty: '', name: 'foo' })
  );

  const [, setFoo] = result.current;

  setFoo('bar');

  await expect.poll(() => result.current[0]).toBe('bar');

  setStorageUser('baz');
  await rerender();

  const other = result.current[0];

  setFoo('qux');
  await rerender();

  const late = result.current[0];

  setStorageUser('foo');
  await rerender();

  const back = result.current[0];

  clearStored();
  await rerender();

  expect([other, late, back, result.current[0]]).toEqual(['', '', 'qux', '']);
});

test('what is kept in memory never stays in this browser', () => {
  setStorageUser('foo');
  keepStored('bar', 'baz');
  keepInMemory('bar');

  const moved = readBar();

  keepStored('bar', 'qux');

  expect([
    moved,
    readBar(),
    window.localStorage.getItem('lab:foo:bar'),
  ]).toEqual(['baz', 'qux', null]);
});

test('the first user to sign in clears what was kept for no one in particular', () => {
  window.localStorage.removeItem('lab:user');
  window.localStorage.setItem('lab:draft:new', '"foo"');
  window.localStorage.setItem('bar', '"baz"');
  window.sessionStorage.setItem('lab:foo:moments', '{}');

  setStorageUser('qux');

  expect([
    window.localStorage.getItem('lab:draft:new'),
    window.localStorage.getItem('bar'),
    window.sessionStorage.getItem('lab:foo:moments'),
  ]).toEqual([null, '"baz"', null]);
});

test('a borrowed storage user is handed back', () => {
  setStorageUser('foo');

  const restore = setStorageUser('bar');

  writeStored('baz', 'qux');
  restore();

  expect([
    readStored('baz', z.string(), ''),
    window.localStorage.getItem('lab:bar:baz'),
  ]).toEqual(['', '"qux"']);
});

test('what doesn’t fit in storage is kept until it does or is removed', () => {
  setStorageUser('foo');
  keepStored('bar', 'baz');

  const full = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
    throw new DOMException('foo', 'QuotaExceededError');
  });

  keepStored('bar', 'qux');

  const kept = readBar();

  removeStored('bar');

  const removed = readBar();

  keepStored('bar', 'quux');
  full.mockRestore();
  keepStored('bar', 'corge');

  expect([kept, removed, readBar()]).toEqual(['qux', '', 'corge']);
});
