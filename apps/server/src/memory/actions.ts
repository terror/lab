import { userDocs } from '@lab/harness';
import { MEMORY_DETAILS_LENGTH, MEMORY_LENGTH } from '@lab/protocol/lengths';
import { HTTPException } from 'hono/http-exception';
import { z } from 'zod';

import { type By, action } from '../actions/action';
import { changeUserDoc, readUserDoc } from '../core/user-docs';
import { found } from '../http/found';
import { projectOf } from '../projects/service';
import { addMemory, editMemory, removeMemory } from './service';

const MISSING = 'Memory not found';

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

export async function requireMemory(ownerId: string, memoryId: string) {
  const doc = await readUserDoc(userDocs.memory, ownerId);

  return found(
    doc?.memories.find((entry) => entry.id === memoryId),
    MISSING
  );
}

export async function requireChatProject({ chatId }: Pick<By, 'chatId'>) {
  const project = chatId && (await projectOf(chatId));

  if (!project) {
    throw new HTTPException(400, { message: 'This chat is not in a project' });
  }

  return project;
}

export const memoryRead = action({
  name: 'memory_read',
  input: z.object({ id }),
  run: async ({ ownerId }, input) => {
    const { details, text } = await requireMemory(ownerId, input.id);

    return { id: input.id, text, ...(details && { details }) };
  },
  say: ({ details, text }) =>
    `${text}\n\n${details ?? 'This memory has no details.'}`,
});

export const memoryAdd = action({
  name: 'remember',
  input: z.object({
    details: factDetails,
    project: z
      .boolean()
      .optional()
      .describe(
        "Pass true for a fact that only matters in this chat's project, such as a deadline or a decision. Leave it out for facts about the user."
      ),
    text: factText,
  }),
  run: async (by, { details, project: scoped, text }) => {
    const project = scoped ? await requireChatProject(by) : undefined;

    const memoryId = by.key.slice(0, 8);

    const added = await changeUserDoc(userDocs.memory, by.ownerId, (doc) =>
      addMemory(doc, {
        ...(by.chatId && { chatId: by.chatId }),
        createdAt: Date.now(),
        ...(details && { details }),
        id: memoryId,
        ...(project && { projectId: project.id }),
        text,
      })
    );

    if (!added) {
      throw new HTTPException(400, { message: FULL });
    }

    return { id: memoryId, text };
  },
  say: (memory) =>
    `Remembered [${memory.id}]: ${memory.text}\n\nThis is a new fact; it now also appears in your fact list.`,
});

export const memoryUpdate = action({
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
  say: (memory) =>
    `Updated [${memory.id}]: ${memory.text}\n\nYour fact list now shows this version.`,
});

export const memoryForget = action({
  name: 'forget',
  input: z.object({ id }),
  run: async ({ ownerId }, input) => {
    const forgotten = await changeUserDoc(userDocs.memory, ownerId, (doc) =>
      removeMemory(doc, input.id)
    );

    return { id: input.id, text: found(forgotten, MISSING).memory.text };
  },
  say: (memory) => `Forgot [${memory.id}].`,
});
