import { expect, test, vi } from 'vitest';

import { shareText } from './share';

test('shared text reads well outside Lab', () => {
  const share = vi.fn(async (_data: ShareData) => undefined);

  vi.stubGlobal('navigator', { share });

  shareText(
    '# foo\n\n- **bar** [baz](https://foo.com) [foo.com](https://foo.com/a)\n\n```\n# qux [foo.com](https://foo.com/a)\n```\n'
  );

  expect(share.mock.calls).toEqual([
    [
      {
        text: 'foo\n\n- bar baz (https://foo.com)\n\n```\n# qux [foo.com](https://foo.com/a)\n```',
      },
    ],
  ]);
});
