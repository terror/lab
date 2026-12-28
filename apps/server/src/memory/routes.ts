import { userDocs } from '@lab/harness';
import {
  INSTRUCTIONS_LENGTH,
  MEMORY_DETAILS_LENGTH,
  MEMORY_LENGTH,
} from '@lab/protocol/lengths';
import { Hono } from 'hono';
import { HTTPException } from 'hono/http-exception';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';

import { requireUser } from '../account/auth';
import { changeUserDoc, readUserDoc } from '../core/user-docs';
import { found } from '../http/found';
import { keyParam, positiveId, validator } from '../http/validator';
import { listProjects } from '../projects/service';
import {
  addMemory,
  editMemory,
  keepMerges,
  listMemories,
  listMerges,
  removeMemory,
  undoMerges,
} from './service';

async function read(ownerId: string) {
  const doc = await readUserDoc(userDocs.memory, ownerId);

  return {
    instructions: doc?.instructions ?? '',
    memories: await listMemories(ownerId, doc?.memories ?? []),
    merges: doc ? listMerges(doc) : [],
    referenceChats: doc?.referenceChats ?? false,
  };
}

const settings = validator(
  'json',
  z.object({
    instructions: z.string().max(INSTRUCTIONS_LENGTH).optional(),
    referenceChats: z.boolean().optional(),
  })
);

const fact = z.string().trim().min(1).max(MEMORY_LENGTH);

const details = z.string().trim().max(MEMORY_DETAILS_LENGTH).optional();

const addition = validator(
  'json',
  z.object({
    chatId: positiveId.optional(),
    details,
    projectId: positiveId.optional(),
    text: fact,
  })
);

const content = validator('json', z.object({ details, text: fact }));

const memory = new Hono()
  .use(requireUser)
  .get('/', async (c) => c.json(await read(c.get('user').id)))
  .patch('/', settings, async (c) => {
    const { instructions, referenceChats } = c.req.valid('json');

    await changeUserDoc(userDocs.memory, c.get('user').id, (doc) => {
      if (instructions !== undefined) {
        doc.instructions = instructions;
      }

      if (referenceChats !== undefined) {
        doc.referenceChats = referenceChats;
      }
    });

    return c.json(await read(c.get('user').id));
  })
  .post('/', addition, async (c) => {
    const fields = c.req.valid('json');

    if (fields.projectId !== undefined) {
      const projects = await listProjects(c.get('user').id);

      found(
        projects.some(({ id }) => id === fields.projectId),
        'Project not found'
      );
    }

    const entry = {
      ...fields,
      createdAt: Date.now(),
      id: randomUUID().slice(0, 8),
    };

    const added = await changeUserDoc(
      userDocs.memory,
      c.get('user').id,
      (doc) => addMemory(doc, entry)
    );

    if (!added) {
      throw new HTTPException(400, { message: 'Memory is full' });
    }

    return c.json(await read(c.get('user').id), 201);
  })
  .post('/merges/undo', async (c) => {
    await changeUserDoc(userDocs.memory, c.get('user').id, (doc) =>
      undoMerges(doc, Date.now())
    );

    return c.json(await read(c.get('user').id));
  })
  .delete('/merges', async (c) => {
    await changeUserDoc(userDocs.memory, c.get('user').id, keepMerges);

    return c.json(await read(c.get('user').id));
  })
  .patch('/:id', keyParam, content, async (c) => {
    const { id } = c.req.valid('param');

    const edited = await changeUserDoc(
      userDocs.memory,
      c.get('user').id,
      (doc) =>
        editMemory(doc, {
          ...c.req.valid('json'),
          id,
          now: Date.now(),
        })
    );

    found(edited, 'Memory not found');

    return c.json(await read(c.get('user').id));
  })
  .delete('/:id', keyParam, async (c) => {
    const { id } = c.req.valid('param');

    const removed = await changeUserDoc(
      userDocs.memory,
      c.get('user').id,
      (doc) => removeMemory(doc, id)
    );

    found(removed, 'Memory not found');

    return c.json(await read(c.get('user').id));
  });

export default memory;
