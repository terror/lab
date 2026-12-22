import { expect, test } from 'vitest';
import { render } from 'vitest-browser-react';

import { ConnectorLogo } from './connector-logo';

test('a known service shows its logo and any other host shows a sigil', async () => {
  const { container } = await render(
    <>
      <ConnectorLogo host='mcp.notion.com' />
      <ConnectorLogo host='notion.com' />
      <ConnectorLogo host='foonotion.com' />
    </>
  );

  expect(
    [...container.children].map((tile) => tile.querySelector('svg') !== null)
  ).toEqual([false, false, true]);
});
