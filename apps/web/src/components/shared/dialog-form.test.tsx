import '@/index.css';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { expect, test, vi } from 'vitest';
import { render } from 'vitest-browser-react';

import { DialogForm } from './dialog-form';

test('the buttons of a dialog taller than the screen stay in view', async () => {
  const screen = await render(
    <Dialog open>
      <DialogContent>
        <DialogForm
          action='foo'
          description='bar'
          onCancel={vi.fn<() => void>()}
          onSubmit={vi.fn<() => void>()}
          ready
          title='baz'
        >
          <div className='h-500' />
        </DialogForm>
      </DialogContent>
    </Dialog>
  );

  await expect
    .element(screen.getByRole('button', { name: 'foo' }))
    .toBeInViewport({ ratio: 1 });
});
