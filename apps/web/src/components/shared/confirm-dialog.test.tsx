import '@/index.css';
import { expect, test } from 'vitest';
import { render } from 'vitest-browser-react';

import { ConfirmDialog } from './confirm-dialog';

test('a confirm dialog wraps a long title', async () => {
  const screen = await render(
    <ConfirmDialog
      action='bar'
      description='baz'
      onConfirm={() => undefined}
      onOpenChange={() => undefined}
      open
      title={'foo'.repeat(40)}
    />
  );

  const dialog = screen.getByRole('alertdialog').element();

  expect([dialog.scrollWidth, dialog.clientWidth]).toEqual([320, 320]);
});
