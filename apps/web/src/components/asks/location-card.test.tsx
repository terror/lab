import { renderWithQuery, stubFetch } from '@/test/helpers';
import { expect, test, vi } from 'vitest';

import { LocationCard } from './location-card';

async function answered(button: string) {
  const fetch = stubFetch(() => new Response(null, { status: 204 }));

  const { screen } = await renderWithQuery(
    <LocationCard active answer={undefined} callId='foo' conversationId={7} />
  );

  await screen.getByRole('button', { name: button }).click();

  await expect.poll(() => screen.getByRole('button').elements().length).toBe(0);

  const [, init] = fetch.mock.calls.at(-1) ?? [];

  const { textContent } = screen.container;

  await screen.unmount();

  return [textContent, typeof init?.body === 'string' && JSON.parse(init.body)];
}

test('sharing sends a rounded position, and declining sends none', async () => {
  vi.spyOn(navigator.geolocation, 'getCurrentPosition').mockImplementation(
    (found) =>
      found({
        coords: { accuracy: 12.3, latitude: 1.234_56, longitude: 2.345_67 },
      } as GeolocationPosition)
  );

  expect([await answered('Share location'), await answered('Not now')]).toEqual(
    [
      [
        'LocationShared',
        {
          answer: '{"accuracy":12,"latitude":1.2346,"longitude":2.3457}',
          callId: 'foo',
        },
      ],
      ['LocationNot shared', { answer: 'denied', callId: 'foo' }],
    ]
  );
});
