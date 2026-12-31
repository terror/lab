import type { ConversationId } from '@earendil-works/pi-durable';
import { schema } from '@lab/db';
import { type ImageType, imageTypes } from '@lab/protocol/schemas';
import { getTableName, sql } from 'drizzle-orm';
import { HTTPException } from 'hono/http-exception';
import { z } from 'zod';

import { apiKey } from '../core/credentials';
import { requireOwner } from '../core/records';
import { report } from '../core/report';
import { checkKey, within } from '../core/requests';
import { queryRows } from '../core/rows';
import { workspaceOf } from '../core/workspaces';
import { env } from '../env';
import { checkStorage, storeUpload } from '../files/storage';
import { readLibrary } from '../library/service';
import { saveWorkspace, workspaceSettings } from '../models/models';
import { requirePayer } from '../transcript/payer';
import { charge, recordUsage } from '../usage/helpers';
import { checkSpend } from '../usage/spend';

const GATEWAY_URL = 'https://ai-gateway.vercel.sh/v1';

const PROVIDER = 'vercel-ai-gateway';

const NOT_CONFIGURED =
  "Image generation isn't set up. The user can add a Vercel AI Gateway key in Settings → Providers.";

const extensions: Record<ImageType, string> = {
  'image/gif': 'gif',
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

const completionSchema = z.object({
  choices: z.array(
    z.object({
      message: z.object({
        content: z.string().nullish(),
        images: z
          .array(z.object({ image_url: z.object({ url: z.string() }) }))
          .default([]),
      }),
    })
  ),
  usage: z
    .object({
      completion_tokens: z.number(),
      cost: z.number().optional(),
      prompt_tokens: z.number(),
    })
    .optional(),
});

const errorSchema = z.object({ error: z.object({ message: z.string() }) });

const catalogSchema = z.object({
  data: z.array(
    z.object({
      id: z.string(),
      modalities: z.object({ output: z.array(z.string()) }),
      name: z.string(),
      pricing: z
        .object({
          image: z.coerce.number().optional(),
          image_dimension_quality_pricing: z
            .array(
              z.object({ cost: z.coerce.number(), size: z.string().optional() })
            )
            .optional(),
        })
        .optional(),
      released: z.number().default(0),
      type: z.string(),
    })
  ),
});

async function complete(
  key: string,
  model: string,
  prompt: string,
  sources: string[],
  signal: AbortSignal | undefined
) {
  const response = await fetch(`${GATEWAY_URL}/chat/completions`, {
    body: JSON.stringify({
      messages: [
        {
          content: [
            { text: prompt, type: 'text' },
            ...sources.map((url) => ({
              image_url: { url },
              type: 'image_url',
            })),
          ],
          role: 'user',
        },
      ],
      modalities: ['text', 'image'],
      model,
    }),
    headers: {
      authorization: `Bearer ${key}`,
      'content-type': 'application/json',
    },
    method: 'POST',
    signal: within(120_000, signal),
  });

  checkKey(response, 'The Vercel AI Gateway');

  if (!response.ok) {
    const message = errorSchema.safeParse(
      await response.json().catch(() => null)
    ).data?.error.message;

    throw new Error(
      `Image generation failed (${response.status})${message ? `: ${message}` : '.'}`
    );
  }

  return completionSchema.parse(await response.json());
}

async function catalog() {
  const response = await fetch(`${GATEWAY_URL}/models`, {
    signal: AbortSignal.timeout(10_000),
  });

  const { data } = catalogSchema.parse(await response.json());

  return data.map(({ pricing, ...model }) => ({
    ...model,
    price:
      pricing?.image ??
      pricing?.image_dimension_quality_pricing?.find(
        ({ size }) => size === 'default'
      )?.cost,
  }));
}

async function catalogPrice(model: string) {
  return (await catalog()).find(({ id }) => id === model)?.price ?? 0;
}

function decode(url: string | undefined) {
  const [, type, data] = /^data:([^;,]+);base64,(.+)$/s.exec(url ?? '') ?? [];

  const mimeType = z.enum(imageTypes).safeParse(type).data;

  return mimeType && data ? { data, mimeType } : undefined;
}

async function reserveLibraryId() {
  const [reserved] = await queryRows<{ id: number }>(
    sql`select nextval(pg_get_serial_sequence(${getTableName(schema.libraryItem)}, 'id'))::int as id`
  );

  if (!reserved) {
    throw new Error('Unable to save the image');
  }

  return reserved.id;
}

async function source(conversationId: ConversationId, id: number) {
  const content = await readLibrary(conversationId, id);

  if (content?.kind !== 'image') {
    throw new Error(`No library image has the id ${id}.`);
  }

  return `data:${content.mimeType};base64,${content.data}`;
}

export async function saveImage(
  ownerId: string,
  {
    content,
    mimeType,
    name,
  }: { content: Uint8Array; mimeType: ImageType; name: string }
) {
  const uploadId = await storeUpload(ownerId, { content, mimeType });

  return {
    libraryId: await reserveLibraryId(),
    mimeType,
    name: `${name.replace(/\.(gif|jpe?g|png|webp)$/i, '')}.${extensions[mimeType]}`,
    size: content.byteLength,
    uploadId,
  };
}

export async function imagesAvailable(workspaceId: number) {
  return (await apiKey(workspaceId, PROVIDER)) !== undefined;
}

async function imageModel(workspaceId: number) {
  const saved = await workspaceSettings(workspaceId);

  return saved?.imageModel ?? env.LAB_IMAGE_MODEL;
}

async function offeredModels(workspaceId: number) {
  if (!(await imagesAvailable(workspaceId))) {
    return [];
  }

  const models = await catalog().catch((error: unknown) => {
    report(error);

    throw new HTTPException(502, { message: 'Unable to load image models' });
  });

  return models
    .filter(
      ({ modalities, price, type }) =>
        type === 'language' &&
        modalities.output.includes('image') &&
        price !== undefined
    )
    .toSorted((a, b) => b.released - a.released)
    .map(({ id, name, price }) => ({ id, name, price }));
}

export async function imageModelChoices(workspaceId: number) {
  const [chosen, models] = await Promise.all([
    imageModel(workspaceId),
    offeredModels(workspaceId),
  ]);

  return { chosen, models };
}

export async function setImageModel(workspaceId: number, id: string) {
  const models = await offeredModels(workspaceId);

  if (!models.some((model) => model.id === id)) {
    throw new HTTPException(400, {
      message: 'This model isn’t available. Choose another one.',
    });
  }

  await saveWorkspace(workspaceId, { imageModel: id });
}

export async function generateImage(
  conversationId: ConversationId,
  { images, name, prompt }: { images: number[]; name: string; prompt: string },
  signal: AbortSignal | undefined
) {
  const workspaceId = await workspaceOf(conversationId);

  const key = await apiKey(workspaceId, PROVIDER);

  if (!key) {
    throw new Error(NOT_CONFIGURED);
  }

  const ownerId = await requireOwner(conversationId);

  await checkSpend(await requirePayer(conversationId));
  await checkStorage(ownerId, 1);

  const sources = await Promise.all(
    images.map((id) => source(conversationId, id))
  );

  const model = await imageModel(workspaceId);

  const { choices, usage } = await complete(
    key,
    model,
    prompt,
    sources,
    signal
  );

  const message = choices[0]?.message;

  const returned = message?.images ?? [];

  const cost =
    usage?.cost ?? (await catalogPrice(model).catch(() => 0)) * returned.length;

  await recordUsage(
    conversationId,
    charge({
      cost,
      input: usage?.prompt_tokens,
      kind: 'image',
      model,
      output: usage?.completion_tokens,
      provider: PROVIDER,
    })
  );

  const image = decode(returned[0]?.image_url.url);

  if (!image) {
    throw new Error(
      `The image model returned no image${message?.content ? `: ${message.content}` : '.'}`
    );
  }

  const saved = await saveImage(ownerId, {
    content: Uint8Array.fromBase64(image.data),
    mimeType: image.mimeType,
    name,
  });

  return { ...saved, data: image.data };
}
