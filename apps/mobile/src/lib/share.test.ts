import { DOCUMENT_BYTES } from '@lab/protocol/lengths';
import { expect, mock, test } from 'bun:test';

await mock.module('expo-file-system', () => ({
  File: class {
    name: string;
    size: number;

    constructor(uri: string) {
      this.name = uri;
      this.size = uri === 'foo' ? DOCUMENT_BYTES + 1 : 1;
    }

    base64 = async () => 'baz';
  },
}));

await mock.module('expo-router', () => ({ useRouter: () => undefined }));

await mock.module('expo-sharing', () => ({
  clearSharedPayloads: () => {},
  getSharedPayloads: () => [
    { mimeType: 'text/plain', shareType: 'file', value: 'foo' },
    { mimeType: 'text/plain', shareType: 'file', value: 'bar' },
    { shareType: 'text', value: 'qux' },
  ],
}));

const { takeShared } = await import('./share');

test('a file that is too large leaves the rest of a share', async () => {
  expect(await takeShared()).toEqual({
    failures: [
      'Couldn’t attach foo because it’s too large. Try a smaller file.',
    ],
    shared: {
      files: [{ data: 'baz', mimeType: 'text/plain', name: 'bar' }],
      text: 'qux',
    },
  });
});
