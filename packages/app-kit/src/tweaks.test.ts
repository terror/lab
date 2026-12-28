import { expect, test } from 'bun:test';

import { readTweaks, setTweaks } from './tweaks';

const tweak = { label: 'foo', name: 'bar', type: 'color', value: 1 } as const;

function page(value: number) {
  return `<script>baz</script><SCRIPT type="application/json" id="lab-tweaks">${JSON.stringify([{ ...tweak, value }])}</SCRIPT><p>qux</p>`;
}

test('tweaks are read from their script and written back in place', () => {
  expect([readTweaks(page(1)), setTweaks(page(1), { bar: 2 })]).toEqual([
    [tweak],
    page(2),
  ]);
});

test('unfinished tweak scripts are read quickly', () => {
  expect(readTweaks('<script id=lab-tweaks'.repeat(2_000))).toEqual([]);
});
