import { client } from './client';
import type { MessageImage } from './transcript';

export function imageUri({
  data,
  mimeType,
}: {
  data: string;
  mimeType: string;
}) {
  return `data:${mimeType};base64,${data}`;
}

export function thumbnailUri(uploadId: string) {
  return client().uploads[':id'].thumbnail.$url({ param: { id: uploadId } })
    .href;
}

export function messageImageUri(chatId: number, image: MessageImage) {
  if ('data' in image) {
    return imageUri(image);
  }

  return client().conversations[':id'].entries[':entryId'].images[
    ':index'
  ].$url({
    param: {
      entryId: String(image.entryId),
      id: String(chatId),
      index: String(image.index),
    },
  }).href;
}
