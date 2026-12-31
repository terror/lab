import { type MemoryState, userDocs } from '@lab/harness';
import {
  INSTRUCTIONS_LENGTH,
  MEMORY_DETAILS_LENGTH,
  MEMORY_LENGTH,
  MEMORY_LIMIT,
} from '@lab/protocol/lengths';
import { Hono } from 'hono';
import { HTTPException } from 'hono/http-exception';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';

import { requireMember } from '../account/members';
import { changeUserDoc, readUserDoc } from '../core/user-docs';
import { found } from '../http/found';
import { keyParam, positiveId, validator } from '../http/validator';
import { findProject } from '../projects/service';
import {
  addMemory,
  editMemory,
  keepMerges,
  listMemories,
  listMerges,
  removeMemory,
  restoreMemory,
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

const record = z.object({
  apart: z.boolean().optional(),
  chatId: positiveId.optional(),
  createdAt: z.number(),
  details,
  id: z.string().min(1).max(36),
  projectId: positiveId.optional(),
  stale: z.boolean().optional(),
  text: fact,
  updatedAt: z.number().optional(),
} satisfies Record<keyof MemoryState['memories'][number], z.ZodType>);

const restoration = validator(
  'json',
  z.object({
    from: z.array(record).max(MEMORY_LIMIT).optional(),
    memory: record,
  })
);

const memory = new Hono()
  .use(requireMember)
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
      found(
        await findProject(c.get('user').id, fields.projectId),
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
  .post('/restore', restoration, async (c) => {
    const fields = c.req.valid('json');

    if (fields.memory.projectId !== undefined) {
      found(
        await findProject(c.get('user').id, fields.memory.projectId),
        'Project not found'
      );
    }

    const restored = await changeUserDoc(
      userDocs.memory,
      c.get('user').id,
      (doc) => restoreMemory(doc, fields)
    );

    if (!restored) {
      throw new HTTPException(400, { message: 'Memory is full' });
    }

    return c.json(await read(c.get('user').id));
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

    const forgotten = found(
      await changeUserDoc(userDocs.memory, c.get('user').id, (doc) =>
        removeMemory(doc, id)
      ),
      'Memory not found'
    );

    return c.json({ ...(await read(c.get('user').id)), forgotten });
  });

export default memory;
