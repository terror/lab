import type { Context } from '@earendil-works/chord/context';
import type { ToolExecutionApi } from '@earendil-works/pi-durable';
import { schema } from '@lab/db';
import type { SavedFile } from '@lab/protocol/details';
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import { inArray } from 'drizzle-orm';
import { HTTPException } from 'hono/http-exception';

import { db } from '../core/db';
import { report } from '../core/report';
import { saveImage } from '../images/service';
import { preparePicture, readPicture } from '../sandbox/pictures';

const PICTURE_LIMIT = 4;

type Part = CallToolResult['content'][number];

type Saved = Awaited<ReturnType<typeof saveImage>>;

async function keep(ownerId: string, name: string, data: string) {
  try {
    const content = Uint8Array.fromBase64(data);

    const picture = await readPicture(content);

    if (!picture || picture.large) {
      return undefined;
    }

    return await saveImage(ownerId, {
      content,
      mimeType: picture.mimeType,
      name,
    });
  } catch (error) {
    if (!(error instanceof HTTPException)) {
      report(error);
    }

    return undefined;
  }
}

function note({ libraryId, name }: Saved): Part {
  return {
    text: `[Image ${name}, shown in the chat and saved to the library as id ${libraryId}]`,
    type: 'text',
  };
}

export async function keepPictures(
  ownerId: string,
  tool: string,
  content: readonly Part[]
) {
  const kept = new Map<Part, Saved>();

  const pictures = content
    .filter((part) => part.type === 'image')
    .slice(0, PICTURE_LIMIT);

  for (const part of pictures) {
    const saved = await keep(ownerId, tool, part.data);

    if (saved) {
      kept.set(part, saved);
    }
  }

  return {
    content: content.map((part) => {
      const saved = kept.get(part);

      return saved ? note(saved) : part;
    }),
    images: [...kept.values()],
  };
}

export async function lookAt(
  images: readonly SavedFile[],
  api: ToolExecutionApi,
  context: Context
) {
  if (images.length === 0) {
    return [];
  }

  const rows = await db
    .select({ content: schema.upload.content, id: schema.upload.id })
    .from(schema.upload)
    .where(
      inArray(
        schema.upload.id,
        images.map(({ uploadId }) => uploadId)
      )
    );

  const contents = new Map(rows.map(({ content, id }) => [id, content]));

  const pictures = await Promise.all(
    images.map(async ({ mimeType, uploadId }) => {
      const content = contents.get(uploadId);

      return content && preparePicture(content, mimeType, api, context);
    })
  );

  return pictures.flatMap((picture) => picture ?? []);
}
