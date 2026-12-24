import { defineExtension, section } from '@earendil-works/pi-durable';
import {
  obj,
  str,
  type MemoryState,
  failure,
  labTool,
  text,
  userDocs,
} from '@lab/harness';
import { randomUUID } from 'node:crypto';

import { requireOwner } from '../core/records';
import { userTimezone } from '../core/timezone';
import { MEMORY_LENGTH, MEMORY_LIMIT } from '../lengths';
import { addMemory, editMemory, removeMemory } from './service';

function render(
  {
    instructions,
    memories,
    referenceChats,
  }: Pick<MemoryState, 'instructions' | 'referenceChats'> & {
    memories: readonly MemoryState['memories'][number][];
  },
  timeZone: string
) {
  const day = new Intl.DateTimeFormat('en-CA', { timeZone });

  const parts = [
    instructions.trim() &&
      `The user's custom instructions:\n${instructions.trim()}`,
    memories.length > 0 &&
      [
        'Things you remember about the user, with their ids for the memory_update and forget tools and the day each was saved or last changed:',
        ...memories.map(
          ({ createdAt, id, text: fact, updatedAt }) =>
            `- [${id}] ${fact} (${day.format(updatedAt ?? createdAt)})`
        ),
      ].join('\n'),
    referenceChats &&
      "You can search and read the user's other chats with chat_search and chat_read when earlier conversations would help, or list the chats from certain days to look back on them.",
  ].filter(Boolean);

  return parts.length > 0 ? parts.join('\n\n') : undefined;
}

const factText = str({
  description: 'The fact to remember, as one short sentence.',
  maxLength: MEMORY_LENGTH,
  minLength: 1,
});

const remember = labTool({
  name: 'remember',
  trims: ['text'],
  description:
    'Save a short, lasting fact about the user or their preferences so you remember it in every future chat. Use it when the user asks you to remember something or shares a preference that will matter later. When it corrects or adds to something you already remember, use memory_update instead.',
  parameters: obj({ text: factText }),
  execute: async ({ text: fact }, api, context) => {
    const id = await api.memo('id', randomUUID().slice(0, 8), context);

    const key = await requireOwner(api.conversationId);

    const saved = await api.commit(
      async (tx) =>
        addMemory(await tx.doc(userDocs.memory, key, null), {
          createdAt: api.now(),
          id,
          text: fact,
        }),
      context
    );

    if (!saved) {
      return failure(
        `Memory is full (${MEMORY_LIMIT} entries). Ask the user what to forget.`
      );
    }

    return {
      details: { id, text: fact },
      output: text(
        `Remembered [${id}]: ${fact}\n\nThis is a new fact; it now also appears in your fact list.`
      ),
    };
  },
});

const update = labTool({
  name: 'memory_update',
  trims: ['text'],
  description:
    'Replace the text of a remembered fact by its id. Use it when a remembered fact has changed, is out of date, or needs more detail, instead of saving a second one.',
  parameters: obj({
    id: str({ description: 'The id of the memory to change.' }),
    text: factText,
  }),
  execute: async ({ id, text: fact }, api, context) => {
    const key = await requireOwner(api.conversationId);

    const updated = await api.commit(
      async (tx) =>
        editMemory(await tx.doc(userDocs.memory, key, null), {
          id,
          now: api.now(),
          text: fact,
        }),
      context
    );

    if (!updated) {
      return failure(`No memory has the id ${id}.`);
    }

    return {
      details: { id, text: fact },
      output: text(
        `Updated [${id}]: ${fact}\n\nYour fact list now shows this version.`
      ),
    };
  },
});

const forget = labTool({
  name: 'forget',
  description:
    'Forget a remembered fact by its id. Use it when the user asks you to forget something or a remembered fact no longer matters. When a fact has changed, use memory_update instead.',
  parameters: obj({
    id: str({ description: 'The id of the memory to forget.' }),
  }),
  execute: async ({ id }, api, context) => {
    const key = await requireOwner(api.conversationId);

    const removed = await api.commit(
      async (tx) => removeMemory(await tx.doc(userDocs.memory, key, null), id),
      context
    );

    if (!removed) {
      return failure(`No memory has the id ${id}.`);
    }

    return {
      details: { id, text: removed.text },
      output: text(`Forgot [${id}].`),
    };
  },
});

export const memory = defineExtension({
  name: 'lab.memory',
  sections: [
    section('memory', async ({ conversationId, read }, context) => {
      const doc = await read.snapshot(
        userDocs.memory,
        await requireOwner(conversationId),
        context
      );

      return doc
        ? render(doc, await userTimezone(conversationId, read, context))
        : undefined;
    }),
  ],
  tools: [remember, update, forget],
});
