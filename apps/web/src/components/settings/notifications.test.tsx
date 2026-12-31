import { installDesktopNotifications } from '@/lib/desktop/notifications';
import { renderWithQuery, stubFetch } from '@/test/helpers';
import { defaultPreferences } from '@lab/protocol/preferences';
import { expect, test, vi } from 'vitest';

import { Notifications } from './notifications';

test('allowing notifications in System Settings turns the switch back on', async () => {
  const invoke = vi.fn(async () => 'granted').mockResolvedValueOnce('denied');

  vi.stubGlobal('labDesktop', { invoke });

  await installDesktopNotifications(vi.fn());

  stubFetch(() => Response.json({ preferences: defaultPreferences }));

  const { screen } = await renderWithQuery(<Notifications />);

  const control = screen.getByRole('switch');

  await expect.element(control).toBeDisabled();

  window.dispatchEvent(new Event('focus'));

  await expect.element(control).toBeEnabled();
});
