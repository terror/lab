import type { Context } from '@earendil-works/chord/context';
import type { ToolExecutionApi } from '@earendil-works/pi-durable';
import { createNodePiImages } from '@earendil-works/pi-durable/images/pi-images/node';
import { DEFAULT_IMAGE_LIMITS } from '@earendil-works/pi-durable/tools';
import type { ImageType } from '@lab/protocol/schemas';

import { takeTurns } from '../core/turns';

const MAX_PIXELS = 50_000_000;

const PREVIEW_SIDE = 512;

const inTurn = takeTurns(2);

const processor = createNodePiImages();

const pictureTypes: Partial<Record<Bun.Image.Format, ImageType>> = {
  gif: 'image/gif',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
};

const animatedTypes = new Set(['image/apng', 'image/gif']);

function isAnimatedPng(content: Uint8Array) {
  const bytes = Buffer.from(content);

  return bytes.subarray(0, bytes.indexOf('IDAT')).includes('acTL');
}

export async function readPicture(content: Uint8Array) {
  try {
    const { format, height, width } = await new Bun.Image(content).metadata();

    const type = pictureTypes[format];

    if (!type) {
      return undefined;
    }

    return {
      height,
      large: width * height > MAX_PIXELS,
      mimeType: type,
      type: format === 'png' && isAnimatedPng(content) ? 'image/apng' : type,
      width,
    };
  } catch {
    return undefined;
  }
}

export async function previewPicture(content: Uint8Array, type: string) {
  const original = { content, type };

  const picture = await readPicture(content);

  if (!picture || picture.large || animatedTypes.has(picture.type)) {
    return original;
  }

  const { height, width } = picture;

  const longest = Math.round(
    (PREVIEW_SIDE * Math.max(height, width)) / Math.min(height, width)
  );

  try {
    const preview = await inTurn(() =>
      new Bun.Image(content)
        .resize(longest, longest, { fit: 'inside', withoutEnlargement: true })
        .webp()
        .bytes()
    );

    return preview.byteLength < content.byteLength
      ? { content: preview, type: 'image/webp' }
      : original;
  } catch {
    return original;
  }
}

export async function preparePicture(
  content: Uint8Array,
  type: string,
  api: ToolExecutionApi,
  context: Context
) {
  const { model } = await api.agent(context);

  const limits =
    model &&
    api.models.getModel(model.provider, model.modelId)?.inputLimits?.images
      ?.resize;

  const prepared = await (
    await processor
  ).prepare(new Uint8Array(content), type, {
    ...DEFAULT_IMAGE_LIMITS,
    ...limits,
  });

  return (
    prepared && {
      data: prepared.data,
      mimeType: prepared.mimeType,
      type: 'image' as const,
    }
  );
}
