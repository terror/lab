import { expect, test } from 'vitest';
import { renderHook } from 'vitest-browser-react';
import { z } from 'zod';

import { useFormDraft } from './form-draft';

const schema = z.string().optional();

async function form(saved: string) {
  const { act, result, unmount } = await renderHook(() =>
    useFormDraft('foo', schema, saved)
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
