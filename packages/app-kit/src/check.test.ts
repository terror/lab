import { expect, test } from 'bun:test';

import { checkNewApp } from './check';

const problems = {
  colors: false,
  dialogs: false,
  errors: [],
  font: false,
  icons: [],
  network: false,
  storage: false,
  tweaks: false,
};

test('scripts that don’t parse, outside addresses and fixed colors are reported', () => {
  expect([
    checkNewApp('<script src="foo">(</script><script>bar</script>'),
    checkNewApp('<script>(</script>'),
    checkNewApp('<img alt="foo" src="https://bar.test/baz">'),
    checkNewApp('<p style="color:#abc;background:#def;fill:#123;">foo</p>'),
    checkNewApp('<style>#abc p{} #def p{} #123 p{}</style>'),
  ]).toEqual([
    undefined,
    { ...problems, errors: ['Unexpected end of file'] },
    { ...problems, network: true },
    { ...problems, colors: true },
    undefined,
  ]);
});

test('repeated unfinished markup is checked quickly', () => {
  expect(
    ['<script>', '<script ', '<img ', '#abc '].map((text) =>
      checkNewApp(text.repeat(60_000))
    )
  ).toEqual([undefined, undefined, undefined, { ...problems, colors: true }]);
});
