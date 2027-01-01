import type { AttachedFile } from '@lab/protocol/schemas';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import {
  launchCameraAsync,
  launchImageLibraryAsync,
  requestCameraPermissionsAsync,
} from 'expo-image-picker';

const MAX_DIMENSION = 2000;

async function encode(uri: string) {
  const image = await ImageManipulator.manipulate(uri, {
    maxHeight: MAX_DIMENSION,
    maxWidth: MAX_DIMENSION,
  }).renderAsync();

  const { base64 } = await image.saveAsync({
    base64: true,
    compress: 0.85,
    format: SaveFormat.WEBP,
  });

  return base64;
}

export async function readPhoto(
  name: string,
  uri: string
): Promise<AttachedFile> {
  const data = await encode(uri).catch(() => undefined);

  if (!data) {
    throw new Error(`Couldn’t convert ${name}. Try a PNG or JPEG instead.`);
  }

  return { data, mimeType: 'image/webp', name, type: 'image' };
}

export async function takePhoto() {
  const { granted } = await requestCameraPermissionsAsync();

  if (!granted) {
    throw new Error('Couldn’t use the camera. Allow access to it in Settings.');
  }

  return launchCameraAsync();
}

export function choosePhotos(room: number) {
  return launchImageLibraryAsync({
    allowsMultipleSelection: true,
    mediaTypes: ['images'],
    orderedSelection: true,
    selectionLimit: room,
  });
}
