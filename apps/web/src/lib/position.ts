import { host } from '@/lib/host';
import type { Position } from '@lab/protocol/schemas';

const WAIT_MS = 15_000;

const FRESH_MS = 60_000;

const UNSEEN =
  'Couldn’t see your location. Allow access to it, or type an address instead.';

function rounded(degrees: number) {
  return Number(degrees.toFixed(4));
}

function browserPosition() {
  return new Promise<Position>((resolve, reject) => {
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => resolve(coords),
      () => reject(new Error(UNSEEN)),
      { enableHighAccuracy: true, maximumAge: FRESH_MS, timeout: WAIT_MS }
    );
  });
}

async function desktopPosition() {
  const position = await host.call('position.read').catch(() => null);

  if (!position) {
    throw new Error(UNSEEN);
  }

  return position;
}

function devicePosition() {
  return host.can('position.read') ? desktopPosition() : browserPosition();
}

export async function currentPosition(): Promise<Position> {
  const { accuracy, latitude, longitude } = await devicePosition();

  return {
    accuracy: Math.round(accuracy),
    latitude: rounded(latitude),
    longitude: rounded(longitude),
  };
}
