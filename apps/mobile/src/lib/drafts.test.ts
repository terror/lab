import { expect, mock, test } from 'bun:test';

void mock.module('react-native', () => ({
  Settings: { get: () => undefined, set: () => {} },
}));

const { readDraft, returnToDraft, writeDraft } = await import('./drafts');

const { setServer } = await import('./server');

const image = (name: string) => ({
  data: 'foo',
  mimeType: 'image/webp' as const,
  name,
  type: 'image' as const,
});

test('a message that comes back goes before what was written since', () => {
  writeDraft(1, { attachments: [image('bar')], content: 'baz' });

  returnToDraft(1, [
    { attachments: [image('foo')], content: 'foo' },
    { attachments: [], content: '' },
    { attachments: [], content: 'bar' },
  ]);

  expect(readDraft(1)).toEqual({
    attachments: [image('foo'), image('bar')],
    content: 'foo\n\nbar\n\nbaz',
  });

  expect(readDraft('new')).toEqual({ attachments: [], content: '' });
});

test('drafts stay with the Lab they were typed in', () => {
  writeDraft(1, { content: 'foo' });
  setServer('https://bar.com');

  expect(readDraft(1)).toEqual({ attachments: [], content: '' });
});
