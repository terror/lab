import type { Context } from '@earendil-works/chord/context';
import type { ToolExecutionApi } from '@earendil-works/pi-durable';
import { createNodePhotonImages } from '@earendil-works/pi-durable/images/node';
import { DEFAULT_IMAGE_LIMITS } from '@earendil-works/pi-durable/tools';

const MAX_PIXELS = 50_000_000;

const processor = createNodePhotonImages();

const pictureTypes: Partial<Record<Bun.Image.Format, string>> = {
  gif: 'image/gif',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
};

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
      large: width * height > MAX_PIXELS,
      type: format === 'png' && isAnimatedPng(content) ? 'image/apng' : type,
    };
  } catch {
    return undefined;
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
