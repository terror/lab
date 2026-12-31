import { installDesktopNotifications } from '@/lib/desktop/notifications';
import { expect, test, vi } from 'vitest';
import { render } from 'vitest-browser-react';

import { Notifications } from './notifications';

test('allowing notifications in System Settings turns the switch back on', async () => {
  const invoke = vi.fn(async () => 'granted').mockResolvedValueOnce('denied');

  vi.stubGlobal('labDesktop', { invoke });

  await installDesktopNotifications(vi.fn());

  const screen = await render(<Notifications />);

  const control = screen.getByRole('switch');

  await expect.element(control).toBeDisabled();

  window.dispatchEvent(new Event('focus'));

  await expect.element(control).toBeEnabled();
});
