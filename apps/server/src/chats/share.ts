import { BACKGROUND_CONTEXT } from '@earendil-works/chord/context';
import { contentText } from '@earendil-works/pi-ai';
import {
  type Conversation,
  type EntryDraft,
  type EntryRecord,
  InboxDoc,
  LiveDoc,
  configure,
} from '@earendil-works/pi-durable';
import { schema } from '@lab/db';
import { ArtifactsDoc, forgetResults, templates } from '@lab/harness';
import { chatActivity } from '@lab/protocol/activity';
import { attachmentTextLimit } from '@lab/protocol/schemas';
import { and, eq, isNull } from 'drizzle-orm';
import { HTTPException } from 'hono/http-exception';

import { db } from '../core/db';
import { harness } from '../core/harness';
import { acceptsImages } from '../models/models';
import {
  HANDOFF_KIND,
  type MessageData,
  messageData,
  messagePerson,
} from '../transcript/message-entry';
import { entryAttachments, prompt, signed } from './messages';
import { answeringModel } from './model';
import { addPeople, checkPeople, setPeople, sharedAgent } from './sharing';
import { allEntries } from './trace';

type Author = NonNullable<MessageData['author']>;

function spoken(entry: EntryRecord, owner: Author) {
  const data = messageData(entry);

  if (data) {
    const content = prompt({
      attachments: entryAttachments(entry),
      author: messagePerson(entry) ?? owner,
      content: data.text,
    });

    return [
      {
        images:
          typeof content === 'string'
            ? []
            : content.filter((part) => part.type === 'image'),
        text: contentText(content),
      },
    ];
  }

  const message = entry.model?.[0];

  const text =
    message?.role === 'assistant' ? contentText(message.content) : '';

  return text ? [{ images: [], text: signed('Lab', text) }] : [];
}

function newest<T extends { text: string }>(
  items: readonly T[],
  limit: number
) {
  let room = limit;

  const dropped = items.findLastIndex(({ text }) => {
    room -= text.length;

    return room < 0;
  });

  return items.slice(dropped + 1);
}

async function handoff(
  conversation: Conversation,
  owner: Author
): Promise<EntryDraft> {
  const [artifacts, entries, model] = await Promise.all([
    harness().snapshot(ArtifactsDoc, conversation.id, BACKGROUND_CONTEXT),
    allEntries(conversation),
    answeringModel(conversation.id),
  ]);

  const said = entries.flatMap((entry) => spoken(entry, owner));

  const kept = newest(said, attachmentTextLimit(model?.contextWindow));

  const text = templates.handoff({
    apps: Object.entries(artifacts?.artifacts ?? {}).map(([id, { title }]) => ({
      id,
      title,
    })),
    cut: kept.length < said.length,
    messages: kept.map((item) => item.text),
  });

  const images = acceptsImages(model)
    ? kept.flatMap((item) => item.images)
    : [];

  return {
    head: 'self',
    kind: HANDOFF_KIND,
    model: [
      {
        content: [{ text, type: 'text' }, ...images],
        role: 'user',
        timestamp: Date.now(),
      },
    ],
  };
}

export async function shareChat(
  owner: Author,
  conversation: Conversation,
  people: readonly string[]
) {
  if (people.length === 0) {
    throw new HTTPException(400, { message: 'Choose people who use Lab' });
  }

  await checkPeople(owner.id, people);

  const { id } = conversation;

  const entry = await handoff(conversation, owner);

  const shared = await db.transaction(async (tx) => {
    const table = schema.conversation;

    const sharedAt = new Date();

    const rows = await tx
      .update(table)
      .set({ lastMessageAt: sharedAt, readAt: sharedAt, sharedAt })
      .where(and(eq(table.id, id), isNull(table.sharedAt)))
      .returning({ id: table.id });

    if (rows.length === 0) {
      return false;
    }

    await tx
      .update(schema.scheduledTask)
      .set({ conversationId: null })
      .where(eq(schema.scheduledTask.conversationId, id));

    await addPeople(tx, id, people);

    await conversation.commit(async (change) => {
      const live = await change.doc(LiveDoc, id);
      const inbox = await change.doc(InboxDoc, id);

      if (chatActivity(live, inbox) !== 'idle') {
        throw new HTTPException(409, {
          message: 'Lab has to finish answering before you can share this chat',
        });
      }

      await configure(change, id, sharedAgent);
      await forgetResults(change, id);
      await conversation.submit(change, { entry, type: 'write' });
    }, BACKGROUND_CONTEXT);

    return true;
  });

  if (!shared) {
    await setPeople(owner.id, id, people);
  }
}
