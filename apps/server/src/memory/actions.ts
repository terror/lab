import { type MemoryState, userDocs } from '@lab/harness';
import { MEMORY_DETAILS_LENGTH, MEMORY_LENGTH } from '@lab/protocol/lengths';
import { HTTPException } from 'hono/http-exception';
import { z } from 'zod';

import { handRouted, operation } from '../actions/operation';
import { changeUserDoc, readUserDoc } from '../core/user-docs';
import { found } from '../http/found';
import { positiveId } from '../http/validator';
import { requireProject } from '../projects/actions';
import {
  addMemory,
  editMemory,
  listMemories,
  listMerges,
  removeMemory,
} from './service';

export const MISSING = 'Memory not found';

export const FULL = 'Memory is full';

const id = z.string().min(1).describe('The id of the memory.');

export const factText = z
  .string()
  .trim()
  .min(1)
  .max(MEMORY_LENGTH)
  .describe('The fact to remember, as one short sentence.');

export const factDetails = z
  .string()
  .trim()
  .max(MEMORY_DETAILS_LENGTH)
  .optional()
  .describe(
    'Longer notes behind the fact, such as steps, lists, or background. You only see them when you call memory_read.'
  );

export const memoryCode = id.describe('Its code, from `lab memory`');

export const takes = { id: 'memory' };

export const record = z.object({
  apart: z.boolean().optional(),
  chatId: positiveId.optional(),
  createdAt: z.number(),
  details: factDetails,
  id: z.string().min(1).max(36),
  projectId: positiveId.optional(),
  stale: z.boolean().optional(),
  text: factText,
  updatedAt: z.number().optional(),
} satisfies Record<keyof MemoryState['memories'][number], z.ZodType>);

export const allMemory = z.object({
  instructions: z.string(),
  memories: z.array(
    record.omit({ chatId: true, projectId: true }).extend({
      chat: z
        .object({ id: z.number(), title: z.string().nullable() })
        .nullable(),
      project: z.object({ id: z.number(), name: z.string() }).nullable(),
    })
  ),
  merges: z.array(
    z.object({ from: z.array(z.string()), id: z.string(), text: z.string() })
  ),
  referenceChats: z.boolean(),
});

export async function readMemory({
  ownerId,
}: {
  ownerId: string;
}): Promise<z.output<typeof allMemory>> {
  const doc = await readUserDoc(userDocs.memory, ownerId);

  return {
    instructions: doc?.instructions ?? '',
    memories: await listMemories(ownerId, doc?.memories ?? []),
    merges: doc ? listMerges(doc) : [],
    referenceChats: doc?.referenceChats ?? false,
  };
}

export async function requireMemory(ownerId: string, memoryId: string) {
  const doc = await readUserDoc(userDocs.memory, ownerId);

  return found(
    doc?.memories.find((entry) => entry.id === memoryId),
    MISSING
  );
}

export const memoryRead = handRouted({
  effect: 'read',
  name: 'memory_read',
  input: z.object({ id }),
  run: async ({ ownerId }, input) => {
    const { details, text } = await requireMemory(ownerId, input.id);

    return { id: input.id, text, ...(details && { details }) };
  },
  say: ({ details, text }) =>
    `${text}\n\n${details ?? 'This memory has no details.'}`,
  chats: { unasked: 'It only reads' },
  agents: { asks: false },
  commands: [],
});

export const memoryAdd = handRouted({
  effect: 'change',
  name: 'remember',
  input: z.object({
    details: factDetails,
    project_id: z
      .number()
      .int()
      .min(1)
      .optional()
      .describe(
        'The id of the project the fact belongs to, for one that only matters there, such as a deadline or a decision. Leave it out for facts about the user.'
      ),
    text: factText,
  }),
  run: async (by, { details, project_id, text }) => {
    if (project_id !== undefined) {
      await requireProject(by.ownerId, project_id);
    }

    const memoryId = by.key.slice(0, 8);

    const added = await changeUserDoc(userDocs.memory, by.ownerId, (doc) =>
      addMemory(doc, {
        ...(by.chatId && { chatId: by.chatId }),
        createdAt: Date.now(),
        ...(details && { details }),
        id: memoryId,
        ...(project_id !== undefined && { projectId: project_id }),
        text,
      })
    );

    if (!added) {
      throw new HTTPException(400, { message: FULL });
    }

    return { id: memoryId, text };
  },
  say: (memory) => `Remembered [${memory.id}]: ${memory.text}`,
  chats: {
    before: async ({ ownerId }, { details, project_id, text }) => {
      const project =
        project_id === undefined
          ? undefined
          : await requireProject(ownerId, project_id);

      return {
        approval: {
          request: {
            action: 'Save a memory',
            summary: [
              text,
              ...(details ? [details] : []),
              ...(project ? [`Only in the “${project.name}” project`] : []),
            ],
          },
          when: 'outside',
        },
      };
    },
    declined: 'The user declined to save this memory.',
    hint: 'This is a new fact; it now also appears in your fact list.',
    note: 'The user approves it first when this chat has read outside content.',
  },
  agents: { asks: false },
  commands: [{ name: 'memory_add' }],
});

export const memoryUpdate = operation({
  effect: 'replace',
  name: 'memory_update',
  input: z.object({ details: factDetails, id, text: factText.optional() }),
  run: async ({ chatId, ownerId }, change) => {
    if (change.details === undefined && change.text === undefined) {
      throw new HTTPException(400, {
        message: 'Pass a text or details to change',
      });
    }

    const text = await changeUserDoc(userDocs.memory, ownerId, (doc) =>
      editMemory(doc, { ...change, chatId, now: Date.now() })
        ? doc.memories.find((entry) => entry.id === change.id)?.text
        : undefined
    );

    return { id: change.id, text: found(text, MISSING) };
  },
  say: (memory) => `Updated [${memory.id}]: ${memory.text}`,
  chats: {
    before: async ({ ownerId }, { details, id: memoryId, text }) => {
      if (details === undefined && text === undefined) {
        return {};
      }

      const current = await requireMemory(ownerId, memoryId);

      return {
        approval: {
          request: {
            action: 'Change a memory',
            summary: [
              `From: ${current.text}`,
              ...(text === undefined ? [] : [`To: ${text}`]),
              ...(details === undefined
                ? []
                : [`Details: ${details || 'No details.'}`]),
            ],
          },
          when: 'outside',
        },
      };
    },
    declined: 'The user declined to change this memory.',
    hint: 'Your fact list now shows this version.',
    note: 'The user approves it first when this chat has read outside content.',
  },
  agents: { asks: false },
  route: {
    answer: readMemory,
    fields: { id: memoryCode, text: factText },
    method: 'patch',
    path: '/:id',
    returns: allMemory,
    summary: 'Change a memory',
  },
  commands: [
    {
      about: 'Change what a memory says',
      name: 'memory_edit',
      show: () => 'Changed the memory',
      takes: { ...takes, text: 'text' },
    },
  ],
});

export const memoryForget = handRouted({
  effect: 'remove',
  name: 'forget',
  input: z.object({ id }),
  run: async ({ ownerId }, input) => {
    const forgotten = await changeUserDoc(userDocs.memory, ownerId, (doc) =>
      removeMemory(doc, input.id)
    );

    return { id: input.id, text: found(forgotten, MISSING).memory.text };
  },
  say: (memory) => `Forgot [${memory.id}].`,
  chats: {
    before: async ({ ownerId }, input) => {
      const { text } = await requireMemory(ownerId, input.id);

      return {
        approval: {
          request: { action: 'Forget a memory', summary: [text] },
          when: 'outside',
        },
        done: { id: input.id, text },
      };
    },
    declined: 'The user declined to forget this memory.',
    note: 'The user approves it first when this chat has read outside content.',
  },
  agents: { asks: 'Ask the user first.' },
  commands: [{ name: 'memory_forget' }],
});
