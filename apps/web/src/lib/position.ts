import type { Position } from '@lab/protocol/schemas';

const WAIT_MS = 15_000;

const FRESH_MS = 60_000;

const UNSEEN =
  'Couldn’t see your location. Allow access to it, or type an address instead.';

function rounded(degrees: number) {
  return Number(degrees.toFixed(4));
}

export function currentPosition() {
  return new Promise<Position>((resolve, reject) => {
    navigator.geolocation.getCurrentPosition(
      ({ coords: { accuracy, latitude, longitude } }) =>
        resolve({
          accuracy: Math.round(accuracy),
          latitude: rounded(latitude),
          longitude: rounded(longitude),
        }),
      () => reject(new Error(UNSEEN)),
      { enableHighAccuracy: true, maximumAge: FRESH_MS, timeout: WAIT_MS }
    );
  });
}
