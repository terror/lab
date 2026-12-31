import { client } from '@/lib/data/client';
import { imageSource } from '@/lib/files/attachment-images';
import type { EntryRecord, InboxState } from '@earendil-works/pi-durable';
import { type Sender, parseMessage, senderOf } from '@lab/protocol/messages';
import { MESSAGE_KIND } from '@lab/protocol/schemas';
import { z } from 'zod';

import { contentText } from './parts';

export type BubbleFile = { name: string; uploadId?: string };

export type UserBubble = {
  files: BubbleFile[];
  id: string;
  images: string[];
  names?: string[];
  sender: Sender;
  text: string;
};

const imagePartSchema = z.object({
  data: z.string(),
  mimeType: z.string(),
  type: z.literal('image'),
});

const modelSchema = z.array(z.object({ content: z.unknown() }));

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
  const message = parseMessage(data);

  const files = (message?.files ?? [])
    .filter(({ type }) => type === 'file')
    .map(({ name, uploadId }) => ({ name, uploadId }));

  return {
    files,
    id,
    images,
    names: [...(message?.files ?? []), ...(message?.pointers ?? [])].map(
      ({ name }) => name
    ),
    sender: senderOf(message ?? {}),
    text: message?.text ?? contentText(content),
  };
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

export function queuedMessages(inbox: InboxState | undefined) {
  return (inbox?.items ?? []).flatMap((item) => {
    const said = item.mode === 'write';

    if (said && item.entry.kind !== MESSAGE_KIND) {
      return [];
    }

    const content = said
      ? modelSchema.safeParse(item.entry.model).data?.[0]?.content
      : item.content;

    const bubble = messageBubble(
      `queued-${item.id}`,
      item.entry?.data,
      said ? '' : item.content,
      imageParts(content).map(imageSource)
    );

    return [
      {
        bubble,
        mode: item.mode,
        submission: Number(item.id),
      },
    ];
  });
}
