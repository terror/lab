import { renderHookWithQuery, stubFetch } from '@/test/helpers';
import { expect, test, vi } from 'vitest';

import { useTimezoneReport } from './schedules';

test('coming back from a trip reports each new timezone', async () => {
  const options = Intl.DateTimeFormat().resolvedOptions();

  const zone = vi.spyOn(Intl.DateTimeFormat.prototype, 'resolvedOptions');

  const reported: unknown[] = [];

  stubFetch((_, init) => {
    reported.push(init?.body);

    return new Response(null, { status: 204 });
  });

  const arrive = (timeZone: string) =>
    zone.mockReturnValue({ ...options, timeZone });

  arrive('Asia/Tokyo');

  await renderHookWithQuery(() => useTimezoneReport());

  await expect.poll(() => reported.length).toBe(1);

  arrive('Europe/Paris');
  document.dispatchEvent(new Event('visibilitychange'));

  await expect.poll(() => reported.length).toBe(2);

  arrive('Asia/Tokyo');
  document.dispatchEvent(new Event('visibilitychange'));

  await expect
    .poll(() => reported)
    .toEqual([
      '{"timezone":"Asia/Tokyo"}',
      '{"timezone":"Europe/Paris"}',
      '{"timezone":"Asia/Tokyo"}',
    ]);
});
