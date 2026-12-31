import { expect, mock, test } from 'bun:test';

void mock.module('react-native', () => ({
  Settings: { get: () => undefined, set: () => {} },
}));

const { readDraft, returnToDraft, writeDraft } = await import('./drafts');

const { setServer } = await import('./server');

test('a message that comes back goes before what was typed since', () => {
  writeDraft(1, 'baz');
  returnToDraft(1, ['foo', '', 'bar']);

  expect(readDraft(1)).toBe('foo\n\nbar\n\nbaz');
  expect(readDraft('new')).toBe('');
});

test('drafts stay with the Lab they were typed in', () => {
  writeDraft(1, 'foo');
  setServer('https://bar.com');

  expect(readDraft(1)).toBe('');
});
