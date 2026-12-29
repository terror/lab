import { expect, test } from 'vitest';
import { render } from 'vitest-browser-react';

import { AutosizeTextarea } from './autosize-textarea';

test('the height follows the width', async () => {
  const screen = await render(
    <div style={{ width: 0 }}>
      <AutosizeTextarea
        placeholder='foo bar baz'
        style={{ lineHeight: '20px', padding: 0, width: '100%' }}
      />
    </div>
  );

  const box = screen.getByRole('textbox').element();

  expect(box.clientHeight).toBeGreaterThan(20);

  box.parentElement!.style.width = '400px';

  await expect.poll(() => box.clientHeight).toBe(20);
});
