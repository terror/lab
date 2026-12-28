import type { Position } from '@lab/protocol/schemas';
import {
  Accuracy,
  getCurrentPositionAsync,
  requestForegroundPermissionsAsync,
} from 'expo-location';

export async function currentPosition(): Promise<Position> {
  const { granted } = await requestForegroundPermissionsAsync();

  if (!granted) {
    throw new Error('Location access is off');
  }

  const {
    coords: { accuracy, latitude, longitude },
  } = await getCurrentPositionAsync({ accuracy: Accuracy.High });

  return { accuracy: accuracy ?? 0, latitude, longitude };
}
