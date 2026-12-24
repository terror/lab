import { defineExtension, section } from '@earendil-works/pi-durable';
import {
  obj,
  str,
  type MemoryState,
  failure,
  labTool,
  requestApproval,
  text,
  userDocs,
  waitingTool,
} from '@lab/harness';
import { randomUUID } from 'node:crypto';

import { requireOwner } from '../core/records';
import { MEMORY_LENGTH, MEMORY_LIMIT } from '../lengths';
import { addMemory, removeMemory } from './service';

function render({
  instructions,
  memories,
  referenceChats,
}: Pick<MemoryState, 'instructions' | 'referenceChats'> & {
  memories: readonly MemoryState['memories'][number][];
}) {
  const parts = [
    instructions.trim() &&
      `The user's custom instructions:\n${instructions.trim()}`,
    memories.length > 0 &&
      [
        'Things you remember about the user, with their ids for the forget tool:',
        ...memories.map(({ id, text: fact }) => `- [${id}] ${fact}`),
      ].join('\n'),
    referenceChats &&
      "You can search and read the user's other chats with chat_search and chat_read when earlier conversations would help, or list the chats from certain days to look back on them.",
  ].filter(Boolean);

  return parts.length > 0 ? parts.join('\n\n') : undefined;
}

const remember = waitingTool({
  name: 'remember',
  trims: ['text'],
  description:
    'Save a short, lasting fact about the user or their preferences so you remember it in every future chat. Use it when the user asks you to remember something or shares a preference that will matter later. The user approves it first.',
  parameters: obj({
    text: str({
      description: 'The fact to remember, as one short sentence.',
      maxLength: MEMORY_LENGTH,
      minLength: 1,
    }),
  }),
  execute: async ({ text: fact }, api, context) => {
    const { approval, approved } = await requestApproval(api, context, {
      action: 'Save a memory',
      summary: [fact],
    });

    if (!approved) {
      return {
        details: { approval },
        output: text('The user declined to save this memory.'),
      };
    }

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
        `Memory is full (${MEMORY_LIMIT} entries). Ask the user what to forget.`,
        { approval }
      );
    }

    return {
      details: { approval, id, text: fact },
      output: text(
        `Remembered [${id}]: ${fact}\n\nThis is a new fact; it now also appears in your fact list.`
      ),
    };
  },
});

const forget = labTool({
  name: 'forget',
  description:
    'Forget a remembered fact by its id. Use it when the user asks you to forget something or a remembered fact is no longer true.',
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

      return doc ? render(doc) : undefined;
    }),
  ],
  tools: [remember, forget],
});
