import {
  ATTACHMENT_LIMIT,
  ATTACHMENT_NAME_LENGTH,
} from '@lab/protocol/lengths';
import type { Attachment } from '@lab/protocol/schemas';
import { useMutation } from '@tanstack/react-query';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import {
  type ImagePickerAsset,
  launchCameraAsync,
  launchImageLibraryAsync,
  requestCameraPermissionsAsync,
} from 'expo-image-picker';
import { Alert } from 'react-native';

import { type DraftKey, readDraft, writeDraft } from './drafts';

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

async function readPhoto({
  fileName,
  uri,
}: ImagePickerAsset): Promise<Attachment> {
  const name = (fileName ?? 'Photo').slice(-ATTACHMENT_NAME_LENGTH);

  const data = await encode(uri).catch(() => undefined);

  if (!data) {
    throw new Error(`Couldn’t convert ${name}. Try a PNG or JPEG instead.`);
  }

  return { data, mimeType: 'image/webp', name, type: 'image' };
}

async function takePhoto() {
  const { granted } = await requestCameraPermissionsAsync();

  if (!granted) {
    throw new Error('Couldn’t use the camera. Allow access to it in Settings.');
  }

  return launchCameraAsync();
}

function room(key: DraftKey) {
  return ATTACHMENT_LIMIT - readDraft(key).attachments.length;
}

function choosePhotos(key: DraftKey) {
  return launchImageLibraryAsync({
    allowsMultipleSelection: true,
    mediaTypes: ['images'],
    orderedSelection: true,
    selectionLimit: room(key),
  });
}

export function useAttachPhotos(key: DraftKey) {
  return useMutation({
    mutationFn: async (source: 'camera' | 'library') => {
      if (room(key) <= 0) {
        throw new Error(`You can attach up to ${ATTACHMENT_LIMIT} files.`);
      }

      const { assets } = await (source === 'camera'
        ? takePhoto()
        : choosePhotos(key));

      return Promise.all((assets ?? []).map(readPhoto));
    },
    onError: ({ message }) => Alert.alert(message),
    onSuccess: (photos) =>
      writeDraft(key, {
        attachments: [...readDraft(key).attachments, ...photos],
      }),
  });
}
