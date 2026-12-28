import { expect, mock, test } from 'bun:test';

const requestForegroundPermissionsAsync = mock();

await mock.module('expo-location', () => ({
  Accuracy: { High: 4 },
  getCurrentPositionAsync: async () => ({
    coords: { accuracy: null, altitude: 3, latitude: 1, longitude: 2 },
  }),
  requestForegroundPermissionsAsync,
}));

const { currentPosition } = await import('./position');

test('the phone says where it is once allowed', async () => {
  requestForegroundPermissionsAsync
    .mockResolvedValueOnce({ granted: false })
    .mockResolvedValueOnce({ granted: true });

  expect(
    await Promise.allSettled([currentPosition(), currentPosition()])
  ).toEqual([
    { reason: new Error('Location access is off'), status: 'rejected' },
    { status: 'fulfilled', value: { accuracy: 0, latitude: 1, longitude: 2 } },
  ]);
});
