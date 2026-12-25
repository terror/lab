import { expect, test } from 'vitest';
import { renderHook } from 'vitest-browser-react';
import { z } from 'zod';

import { useFormDraft } from './form-draft';
import { writeStored } from './storage';

const schema = z.string().optional();

async function form(saved: string, versioned = false) {
  const { act, result, unmount } = await renderHook(() =>
    useFormDraft('foo', schema, saved, versioned)
  );

  return { act, result, unmount };
}

test('a form keeps what was typed until it is saved or discarded', async () => {
  const first = await form('bar');

  await first.act(() => first.result.current.setValue('baz'));
  await first.unmount();

  const { act, result } = await form('bar');

  const values = [result.current.value];

  await act(() => result.current.settle('qux'));
  values.push(result.current.value);

  await act(() => result.current.settle('baz'));
  values.push(result.current.value);

  await act(() => result.current.setValue('baz'));
  await act(() => result.current.discard());
  values.push(result.current.value);

  await act(() => result.current.setValue('baz'));
  await act(() => result.current.setValue('bar'));

  expect([values, window.localStorage.getItem('lab:foo:form:foo')]).toEqual([
    ['baz', 'baz', 'bar', 'bar'],
    null,
  ]);
});

test('a draft of something saved gives way once a newer version is saved', async () => {
  async function reopened(saved: string) {
    const { result, unmount } = await form(saved, true);

    const { value } = result.current;

    await unmount();

    return value;
  }

  writeStored('form:foo', 'foo');

  const old = await reopened('bar');

  const { act, result, unmount } = await form('bar', true);

  await act(() => result.current.setValue('baz'));
  await unmount();

  const values = [await reopened('bar'), await reopened('qux')];

  await act(() => result.current.settle('quux'));

  expect([old, ...values, await reopened('quux')]).toEqual([
    'bar',
    'baz',
    'qux',
    'baz',
  ]);
});
