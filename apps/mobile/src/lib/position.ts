import type { Position } from '@lab/protocol/schemas';
import {
  Accuracy,
  getCurrentPositionAsync,
  requestForegroundPermissionsAsync,
} from 'expo-location';

const UNSEEN =
  'Couldn’t see your location. Allow access to it in Settings, or type an address instead.';

function rounded(degrees: number) {
  return Number(degrees.toFixed(4));
}

export async function currentPosition(): Promise<Position> {
  const { granted } = await requestForegroundPermissionsAsync();

  if (!granted) {
    throw new Error(UNSEEN);
  }

  const { coords } = await getCurrentPositionAsync({
    accuracy: Accuracy.High,
  }).catch((error: unknown) => {
    throw new Error(UNSEEN, { cause: error });
  });

  return {
    accuracy: Math.round(coords.accuracy ?? 0),
    latitude: rounded(coords.latitude),
    longitude: rounded(coords.longitude),
  };
}
