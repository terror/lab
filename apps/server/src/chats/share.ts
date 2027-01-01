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
import { isShared, isTemporary } from '../core/records';
import { HANDOFF_KIND } from '../transcript/message-entry';
import { keepChat } from './changes';
import { type Person, pickPerson } from './named-people';
import {
  addPeople,
  addToChat,
  chatMembers,
  checkPeople,
  removeFromChat,
  setPeople,
  sharedAgent,
} from './sharing';
import { checkLasting } from './temporary';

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

  checkLasting(await isTemporary(id));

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
  const picked = await pickPerson(ownerId, person, {
    members: async () => chatMembers(conversation.id),
    shared,
    thing: 'chat',
  });

  return shareWith(ownerId, conversation, { picked, shared });
}
