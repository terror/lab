import { type Position, positionSchema } from '@lab/protocol/schemas';

import { inDesktopApp } from './native';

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
  const found = await window.labDesktop?.invoke('locate').catch(() => null);

  const { data } = positionSchema.safeParse(found);

  if (!data) {
    throw new Error(UNSEEN);
  }

  return data;
}

function devicePosition() {
  return inDesktopApp() ? desktopPosition() : browserPosition();
}

export async function currentPosition(): Promise<Position> {
  const { accuracy, latitude, longitude } = await devicePosition();

  return {
    accuracy: Math.round(accuracy),
    latitude: rounded(latitude),
    longitude: rounded(longitude),
  };
}
