import { type Attachment, imageTypes } from '@lab/protocol/schemas';

type ImageType = (typeof imageTypes)[number];

const MAX_DIMENSION = 2000;

const MAX_IMAGE_BYTES = 4_000_000;

export function isHeic(file: File) {
  return file.type === 'image/heic' || file.type === 'image/heif';
}

export function isImageType(type: string): type is ImageType {
  return imageTypes.some((candidate) => candidate === type);
}

function encode(blob: Blob) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();

    reader.addEventListener('load', () => {
      const url = typeof reader.result === 'string' ? reader.result : '';

      resolve(url.slice(url.indexOf(',') + 1));
    });

    reader.addEventListener('error', () => reject(reader.error));

    reader.readAsDataURL(blob);
  });
}

async function shrink(file: File) {
  if (file.type === 'image/gif') {
    return file;
  }

  const bitmap = await createImageBitmap(file);

  const scale = Math.min(
    1,
    MAX_DIMENSION / Math.max(bitmap.width, bitmap.height)
  );

  if (scale === 1 && file.size <= MAX_IMAGE_BYTES && isImageType(file.type)) {
    bitmap.close();
    return file;
  }

  const width = Math.round(bitmap.width * scale);
  const height = Math.round(bitmap.height * scale);

  const canvas = new OffscreenCanvas(width, height);

  canvas.getContext('2d')?.drawImage(bitmap, 0, 0, width, height);
  bitmap.close();

  const blob = await canvas.convertToBlob({
    quality: 0.85,
    type: 'image/webp',
  });

  return blob.size <= MAX_IMAGE_BYTES
    ? blob
    : canvas.convertToBlob({ quality: 0.85, type: 'image/jpeg' });
}

export async function readImage(file: File): Promise<Attachment> {
  const blob = await shrink(file).catch(() => undefined);

  if (!blob || !isImageType(blob.type)) {
    throw new Error(
      `Couldn’t convert ${file.name}. Try a PNG or JPEG instead.`
    );
  }

  if (blob.size > MAX_IMAGE_BYTES) {
    throw new Error(
      `Couldn’t attach ${file.name} because it’s too large. Try a smaller image.`
    );
  }

  return {
    data: await encode(blob),
    mimeType: blob.type,
    name: file.name,
    type: 'image',
  };
}

export function imageSource({
  data,
  mimeType,
}: {
  data: string;
  mimeType: string;
}) {
  return `data:${mimeType};base64,${data}`;
}
