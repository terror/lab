import { type Position, positionSchema } from '@lab/protocol/schemas';

import { inDesktopApp, inPhoneApp, onNative, tellPhone } from './native';

const WAIT_MS = 15_000;

const PROMPT_MS = 60_000;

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

function phonePosition() {
  return new Promise<Position>((resolve, reject) => {
    const settle = (detail: string) => {
      stop();
      clearTimeout(timer);

      const { data } = positionSchema.safeParse(JSON.parse(detail));

      if (data) {
        resolve(data);
      } else {
        reject(new Error(UNSEEN));
      }
    };

    const stop = onNative('lab:position', settle);

    const timer = setTimeout(() => settle('null'), PROMPT_MS);

    tellPhone({ type: 'locate' });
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
  if (inDesktopApp()) {
    return desktopPosition();
  }

  return inPhoneApp() ? phonePosition() : browserPosition();
}

export async function currentPosition(): Promise<Position> {
  const { accuracy, latitude, longitude } = await devicePosition();

  return {
    accuracy: Math.round(accuracy),
    latitude: rounded(latitude),
    longitude: rounded(longitude),
  };
}
