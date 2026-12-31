import { BACKGROUND_CONTEXT } from '@earendil-works/chord/context';
import {
  type Conversation,
  type EntryDraft,
  InboxDoc,
  LiveDoc,
  configure,
} from '@earendil-works/pi-durable';
import { schema } from '@lab/db';
import { chatActivity } from '@lab/protocol/activity';
import { and, eq, isNull } from 'drizzle-orm';
import { HTTPException } from 'hono/http-exception';

import { db } from '../core/db';
import { isShared } from '../core/records';
import { HANDOFF_KIND } from '../transcript/message-entry';
import { keepChat } from './changes';
import { type Person, nameList, namedPeople, pickPeople } from './named-people';
import {
  addPeople,
  addToChat,
  chatMembers,
  checkPeople,
  removeFromChat,
  setPeople,
  sharedAgent,
} from './sharing';

async function sharedStart(conversation: Conversation): Promise<EntryDraft> {
  const { entries, head } = await conversation.context(BACKGROUND_CONTEXT);

  return {
    head: head?.head ?? entries[0]?.id ?? 'self',
    kind: HANDOFF_KIND,
    ...(head?.model && { model: head.model }),
  };
}

async function openChat(
  ownerId: string,
  conversation: Conversation,
  people: readonly string[]
) {
  if (people.length === 0) {
    throw new HTTPException(400, { message: 'Choose people who use Lab' });
  }

  await checkPeople(ownerId, people);

  const { id } = conversation;

  const entry = await sharedStart(conversation);

  return db.transaction(async (tx) => {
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

    await keepChat(id, tx);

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
      await conversation.admit(change, { entry, type: 'write' });
    }, BACKGROUND_CONTEXT);

    return true;
  });
}

export async function shareChat(
  ownerId: string,
  conversation: Conversation,
  people: readonly string[]
) {
  if (!(await openChat(ownerId, conversation, people))) {
    await setPeople(ownerId, conversation.id, people);
  }
}

export async function shareWith(
  ownerId: string,
  conversation: Conversation,
  { picked, shared }: { picked: readonly Person[]; shared: boolean }
) {
  const { id } = conversation;

  const ids = picked.map((person) => person.id);

  if (!shared) {
    await removeFromChat(id, ids);
  } else if (
    (await isShared(id)) ||
    !(await openChat(ownerId, conversation, ids))
  ) {
    await addToChat(ownerId, id, ids);
  }

  return (await chatMembers(id)).map(({ name }) => name);
}

export async function shareWithNamed(
  ownerId: string,
  conversation: Conversation,
  { person, shared }: { person: string; shared: boolean }
) {
  const { id } = conversation;

  if (!shared) {
    const members = await chatMembers(id);

    const { people: picked } = pickPeople(members, [person]);

    if (!picked) {
      throw new HTTPException(404, {
        message:
          members.length > 0
            ? `You share this chat with ${nameList(members)}. None of them is the only one called “${person}”.`
            : 'You don’t share this chat with anyone',
      });
    }

    return shareWith(ownerId, conversation, { picked, shared });
  }

  const { people: picked, problem } = await namedPeople(ownerId, [person]);

  if (!picked) {
    throw new HTTPException(400, { message: problem });
  }

  return shareWith(ownerId, conversation, { picked, shared });
}
