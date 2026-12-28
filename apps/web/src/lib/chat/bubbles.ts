import { imageSource } from '@/lib/data/attachment-images';
import { client } from '@/lib/data/client';
import type { EntryRecord, InboxState } from '@earendil-works/pi-durable';
import { z } from 'zod';

import { contentText } from './parts';

export type BubbleFile = { name: string; uploadId?: string };

export type UserBubble = {
  files?: BubbleFile[];
  id: string;
  images?: string[];
  text: string;
};

const imagePartSchema = z.object({
  data: z.string(),
  mimeType: z.string(),
  type: z.literal('image'),
});

const messageDataSchema = z.object({
  files: z
    .array(
      z.object({
        name: z.string(),
        type: z.enum(['file', 'image']),
        uploadId: z.string().optional(),
      })
    )
    .optional(),
  scheduled: z.object({ task: z.number() }).optional().catch(undefined),
  text: z.string().optional(),
});

function imageParts(content: unknown) {
  if (!Array.isArray(content)) {
    return [];
  }

  return content.flatMap((part: unknown) => {
    const image = imagePartSchema.safeParse(part);

    return image.success ? [image.data] : [];
  });
}

function messageImages(chatId: number, content: unknown, entry: EntryRecord) {
  return imageParts(content).map((image, index) => {
    if (image.data) {
      return imageSource(image);
    }

    return client.conversations[':id'].entries[':entryId'].images[
      ':index'
    ].$url({
      param: {
        entryId: String(entry.id),
        id: String(chatId),
        index: String(index),
      },
    }).href;
  });
}

function messageBubble(
  id: string,
  data: unknown,
  content: Parameters<typeof contentText>[0],
  images: string[]
) {
  const message = messageDataSchema.safeParse(data).data;

  const files = (message?.files ?? [])
    .filter(({ type }) => type === 'file')
    .map(({ name, uploadId }) => ({ name, uploadId }));

  return { files, id, images, text: message?.text ?? contentText(content) };
}

export function entryBubble(chatId: number, id: string, entry: EntryRecord) {
  const content = entry.model?.[0]?.content;

  return messageBubble(
    id,
    entry.data,
    content,
    messageImages(chatId, content, entry)
  );
}

export function scheduledTask(data: unknown) {
  return messageDataSchema.safeParse(data).data?.scheduled?.task;
}

export function queuedMessages(inbox: InboxState | undefined) {
  return (inbox?.items ?? []).flatMap((item) => {
    if (item.mode === 'write') {
      return [];
    }

    const bubble = messageBubble(
      `queued-${item.id}`,
      item.entry?.data,
      item.content,
      imageParts(item.content).map(imageSource)
    );

    return [{ bubble, submission: Number(item.id) }];
  });
}
