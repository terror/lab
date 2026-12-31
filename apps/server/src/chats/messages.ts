import { BACKGROUND_CONTEXT } from '@earendil-works/chord/context';
import {
  AgentDoc,
  type Conversation,
  type ConversationId,
  type EntryRecord,
  InboxDoc,
  type InboxItem,
  LiveDoc,
  type SubmissionId,
  type UserInput,
  configure,
} from '@earendil-works/pi-durable';
import { assertNever } from '@lab/protocol/assert';
import { ATTACHMENT_LIMIT, POINTER_LIMIT } from '@lab/protocol/lengths';
import { asksLab, mentioned, named } from '@lab/protocol/mentions';
import { type Writer, storedSender } from '@lab/protocol/messages';
import {
  type AttachedFile,
  type Attachment,
  MAX_ATTACHMENT_TEXT,
  MAX_IMAGE_DATA,
  MESSAGE_KIND,
  type Pointer,
  attachmentSchema,
  attachmentTextLimit,
  splitAttachments,
} from '@lab/protocol/schemas';
import { HTTPException } from 'hono/http-exception';
import { z } from 'zod';

import { connectorsExtensionName } from '../connectors/names';
import { harness } from '../core/harness';
import { requireOwner } from '../core/records';
import { checkStorage } from '../files/storage';
import { BODY_BYTES } from '../http/validator';
import { acceptsImages } from '../models/models';
import {
  type MessageData,
  messageData,
  messagePerson,
  queuedEntry,
} from '../transcript/message-entry';
import { checkSpend } from '../usage/spend';
import { settleModel } from './model';
import { chatPeople } from './sharing';

type QueuedInput = Exclude<InboxItem, { mode: 'write' }>;

export const MESSAGE_LENGTH = 4_000_000;

const BYTES_PER_CHAR = 3;

export const MESSAGE_BYTES = BYTES_PER_CHAR * MESSAGE_LENGTH + BODY_BYTES;

export const DRAFT_BYTES =
  MESSAGE_BYTES +
  BYTES_PER_CHAR * MAX_ATTACHMENT_TEXT +
  ATTACHMENT_LIMIT * MAX_IMAGE_DATA;

export const draftSchema = z.object({
  attachments: z
    .array(attachmentSchema)
    .refine((attachments) => {
      const { files, pointers } = splitAttachments(attachments);

      return (
        files.length <= ATTACHMENT_LIMIT && pointers.length <= POINTER_LIMIT
      );
    }, 'This message has too many attachments')
    .default([]),
  content: z.string().trim(),
});

type Draft = z.infer<typeof draftSchema>;

export function nonEmpty(draft: Draft) {
  return (
    draft.content.length > 0 ||
    splitAttachments(draft.attachments).files.length > 0
  );
}

export const emptyMessage = {
  message: 'A message needs text or an attachment',
};

function escape(value: string) {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('"', '&quot;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;');
}

export function signed(name: string, text: string) {
  return `<message from="${escape(name)}">\n${text.replace(/<(?=\/?message\b)/gi, '&lt;')}\n</message>`;
}

function meaning(pointer: Pointer) {
  switch (pointer.kind) {
    case 'app':
      return `The app with the artifact id "${escape(pointer.id)}" in chat ${pointer.chat}.`;
    case 'chat':
      return `The chat with the id ${pointer.id}. Read it with chat_read.`;
    case 'connector':
      return 'A connected service. Look there first.';
    case 'project':
      return `The project with the id ${pointer.id}.`;
    default:
      return assertNever(pointer);
  }
}

function prompt(
  {
    attachments,
    content,
    pointers,
  }: { attachments: AttachedFile[]; content: string; pointers: Pointer[] },
  author: { name: string } | undefined
) {
  const things = pointers.map(
    (pointer) =>
      `<mentioned name="${escape(pointer.name)}">\n${meaning(pointer)}\n</mentioned>`
  );

  const files = attachments
    .filter((attachment) => attachment.type === 'file')
    .map(
      ({ name, text }) =>
        `<file name="${escape(name)}">\n${text.replace(/<(?=\/file\b)/gi, '&lt;')}\n</file>`
    );

  const images = attachments
    .filter((attachment) => attachment.type === 'image')
    .map(({ data, mimeType }) => ({ data, mimeType, type: 'image' as const }));

  const body = [content, ...things, ...files].filter(Boolean).join('\n\n');

  const text = author ? signed(author.name, body) : body;

  if (images.length === 0) {
    return text;
  }

  return text ? [{ text, type: 'text' as const }, ...images] : images;
}

export function checkAttachments(
  model: Parameters<typeof acceptsImages>[0],
  attachments: Attachment[]
) {
  if (
    attachments.some(({ type }) => type === 'image') &&
    !acceptsImages(model)
  ) {
    throw new HTTPException(400, { message: 'This model can’t read images' });
  }

  const text = attachments.reduce(
    (total, attachment) =>
      attachment.type === 'file' ? total + attachment.text.length : total,
    0
  );

  if (text > attachmentTextLimit(model?.contextWindow)) {
    throw new HTTPException(400, {
      message: `These files have too much text for ${model?.name ?? 'this model'}`,
    });
  }
}

function entryFile(attachment: AttachedFile): MessageData['files'][number] {
  switch (attachment.type) {
    case 'file':
      return {
        name: attachment.name,
        text: attachment.text,
        type: 'file',
        ...(attachment.uploadId && { uploadId: attachment.uploadId }),
      };
    case 'image':
      return { name: attachment.name, type: 'image' };
    default:
      return assertNever(attachment);
  }
}

function draftAttachments(
  files: MessageData['files'],
  content: UserInput | undefined
) {
  const images = Array.isArray(content)
    ? content.flatMap((part) => (part.type === 'image' ? [part] : []))
    : [];

  const pictures = files.filter(({ type }) => type === 'image');

  return files.flatMap((file) => {
    const attachment = attachmentSchema.safeParse(
      file.type === 'image'
        ? { ...images[pictures.indexOf(file)], name: file.name, type: 'image' }
        : file
    );

    return attachment.success ? [attachment.data] : [];
  });
}

export function entryAttachments(entry: EntryRecord) {
  const message = entry.model?.[0];

  const data = messageData(entry);

  return [
    ...draftAttachments(
      data?.files ?? [],
      message?.role === 'user' ? message.content : undefined
    ),
    ...(data?.pointers ?? []),
  ];
}

async function queuedInputs(id: ConversationId) {
  const inbox = await harness().snapshot(InboxDoc, id, BACKGROUND_CONTEXT);

  return (inbox?.items ?? []).flatMap((item) =>
    item.mode === 'write' ? [] : [item]
  );
}

function queuedAuthor(item: InboxItem) {
  const entry = queuedEntry(item);

  return entry && messagePerson(entry);
}

export async function firstQueuedAuthor(id: ConversationId) {
  const [first] = await queuedInputs(id);

  return first && queuedAuthor(first);
}

export async function checkWithdraw(
  userId: string,
  id: ConversationId,
  submissionId: SubmissionId
) {
  const inbox = await harness().snapshot(InboxDoc, id, BACKGROUND_CONTEXT);

  const item = inbox?.items.find(({ id: queued }) => queued === submissionId);

  const author = item && queuedAuthor(item);

  if (author && author.id !== userId) {
    throw new HTTPException(403, {
      message: 'Only the person who wrote this message can cancel it',
    });
  }
}

function queuedDrafts(items: readonly QueuedInput[]) {
  return items.flatMap((item) => {
    const data = item.entry && messageData(item.entry);

    return data && data.sender.kind !== 'schedule'
      ? [
          {
            attachments: [
              ...draftAttachments(data.files, item.content),
              ...data.pointers,
            ],
            content: data.text,
          },
        ]
      : [];
  });
}

async function withdrawAuthored(userId: string, id: ConversationId) {
  const withdrawn: QueuedInput[] = [];

  for (const item of await queuedInputs(id)) {
    if (queuedAuthor(item)?.id !== userId) {
      continue;
    }

    const result = await harness().abortSubmission(
      item.id,
      BACKGROUND_CONTEXT,
      id
    );

    if (result === 'aborted') {
      withdrawn.push(item);
    }
  }

  return withdrawn;
}

async function answerQueued(conversation: Conversation) {
  if ((await queuedInputs(conversation.id)).length === 0) {
    return;
  }

  await conversation.commit(async (tx) => {
    const { run } = await tx.doc(LiveDoc, conversation.id);

    if (!run) {
      await conversation.admit(tx, { type: 'continue' });
    }
  }, BACKGROUND_CONTEXT);
}

export async function stopAnswer(userId: string, conversation: Conversation) {
  const authored = await withdrawAuthored(userId, conversation.id);

  const { withdrawn } = await conversation.abort(BACKGROUND_CONTEXT);

  await answerQueued(conversation);

  return queuedDrafts([
    ...authored,
    ...withdrawn.filter(
      ({ conversationId }) => conversationId === conversation.id
    ),
  ]);
}

function attachmentBytes(attachments: readonly AttachedFile[]) {
  return attachments.reduce((total, attachment) => {
    switch (attachment.type) {
      case 'file':
        return total + Buffer.byteLength(attachment.text);
      case 'image':
        return total + Math.floor((attachment.data.length * 3) / 4);
      default:
        return assertNever(attachment);
    }
  }, 0);
}

export async function selectConnectors(
  conversation: Conversation,
  ownerId: string
) {
  const name = connectorsExtensionName(ownerId);

  await conversation.commit(async (tx) => {
    const stored = (await tx.doc(AgentDoc, conversation.id)).extensions;

    if (Array.isArray(stored) || stored?.add?.includes(name)) {
      return;
    }

    await configure(tx, conversation.id, {
      extensions: {
        add: [...(stored?.add ?? []), name].map((added) => ({ name: added })),
        remove: (stored?.remove ?? []).map((removed) => ({ name: removed })),
      },
    });
  }, BACKGROUND_CONTEXT);
}

async function mentionsIn(
  text: string,
  author: { id: string } | undefined,
  ownerId: string,
  id: ConversationId
) {
  if (!author || !text.includes('@')) {
    return [];
  }

  const { owner, people } = await chatPeople(ownerId, id);

  return mentioned(text, [...(owner ? [owner] : []), ...people])
    .map((person) => person.id)
    .filter((person) => person !== author.id);
}

export async function submitMessage(
  conversation: Conversation,
  draft: Draft & { requestId?: string; writer: Writer },
  whenBusy: 'followUp' | 'steer' = 'followUp'
) {
  if (draft.content.length > MESSAGE_LENGTH) {
    throw new HTTPException(400, { message: 'This message is too long' });
  }

  const ownerId = await requireOwner(conversation.id);

  const { files, pointers: given } = splitAttachments(draft.attachments);

  const pointers = named(draft.content, given);

  const { writer } = draft;

  const author = writer.kind === 'person' ? writer : undefined;

  const asked = !author || asksLab(draft.content);

  if (asked) {
    await checkSpend(author?.id ?? ownerId);
  }

  await checkStorage(ownerId, attachmentBytes(files), author?.id);

  if (asked) {
    await settleModel(conversation);
  }

  await selectConnectors(conversation, ownerId);

  const mentions = await mentionsIn(
    draft.content,
    author,
    ownerId,
    conversation.id
  );

  const content = prompt(
    { attachments: files, content: draft.content, pointers },
    author
  );

  const entry = {
    kind: MESSAGE_KIND,
    data: {
      ...storedSender(writer, asked),
      files: files.map(entryFile),
      ...(mentions.length > 0 && { mentions }),
      ...(pointers.length > 0 && { pointers }),
      text: draft.content,
    } satisfies MessageData,
  };

  if (!asked) {
    return conversation.submit(
      {
        entry: {
          ...entry,
          model: [{ content, role: 'user', timestamp: Date.now() }],
        },
        requestId: draft.requestId,
        type: 'write',
      },
      BACKGROUND_CONTEXT
    );
  }

  return conversation.submit(
    {
      content,
      entry,
      onAbort: author && 'keep',
      requestId: draft.requestId,
      type: 'input',
      whenBusy,
    },
    BACKGROUND_CONTEXT
  );
}
