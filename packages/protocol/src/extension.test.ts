import { expect, test } from 'bun:test';

import { EXTENSION_ANCESTORS, isExtension, opensInPanel } from './extension';

test('only Lab’s own extension in Chrome, and any in Firefox, is one', () => {
  const [chrome = ''] = EXTENSION_ANCESTORS;

  const origins = [
    chrome,
    `${chrome}.example.com`,
    `chrome-extension://${'a'.repeat(32)}`,
    'moz-extension://00000000-0000-4000-8000-000000000000',
    'moz-extension://foo',
    'https://example.com',
  ];

  expect(origins.map(isExtension)).toEqual([
    true,
    false,
    false,
    true,
    false,
    false,
  ]);
});

test('pages that hand out access never open in the panel', () => {
  const paths = [
    '/',
    '/c/1',
    '/library',
    '/settings',
    '/Connect',
    '/connect',
    '/connect/',
    '/desktop',
    '/set-password',
    '/terminal',
    '//example.com',
    '/api/docs',
    '/cfoo',
    '/docs/$/..%2f..%2Fconnect',
    '/docs/..%5Cconnect',
  ];

  expect(paths.filter(opensInPanel)).toEqual([
    '/',
    '/c/1',
    '/library',
    '/settings',
  ]);
});
