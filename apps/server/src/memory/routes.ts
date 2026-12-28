import { BACKGROUND_CONTEXT } from '@earendil-works/chord/context';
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
import { harness } from '../core/harness';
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
  const doc = await harness().snapshot(
    userDocs.memory,
    ownerId,
    BACKGROUND_CONTEXT
  );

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

    await harness().commit(async (tx) => {
      const doc = await tx.doc(userDocs.memory, c.get('user').id, null);

      if (instructions !== undefined) {
        doc.instructions = instructions;
      }

      if (referenceChats !== undefined) {
        doc.referenceChats = referenceChats;
      }
    }, BACKGROUND_CONTEXT);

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

    const added = await harness().commit(
      async (tx) =>
        addMemory(await tx.doc(userDocs.memory, c.get('user').id, null), entry),
      BACKGROUND_CONTEXT
    );

    if (!added) {
      throw new HTTPException(400, { message: 'Memory is full' });
    }

    return c.json(await read(c.get('user').id), 201);
  })
  .post('/merges/undo', async (c) => {
    await harness().commit(
      async (tx) =>
        undoMerges(
          await tx.doc(userDocs.memory, c.get('user').id, null),
          Date.now()
        ),
      BACKGROUND_CONTEXT
    );

    return c.json(await read(c.get('user').id));
  })
  .delete('/merges', async (c) => {
    await harness().commit(
      async (tx) =>
        keepMerges(await tx.doc(userDocs.memory, c.get('user').id, null)),
      BACKGROUND_CONTEXT
    );

    return c.json(await read(c.get('user').id));
  })
  .patch('/:id', keyParam, content, async (c) => {
    const { id } = c.req.valid('param');

    const edited = await harness().commit(
      async (tx) =>
        editMemory(await tx.doc(userDocs.memory, c.get('user').id, null), {
          ...c.req.valid('json'),
          id,
          now: Date.now(),
        }),
      BACKGROUND_CONTEXT
    );

    found(edited, 'Memory not found');

    return c.json(await read(c.get('user').id));
  })
  .delete('/:id', keyParam, async (c) => {
    const { id } = c.req.valid('param');

    const removed = await harness().commit(
      async (tx) =>
        removeMemory(await tx.doc(userDocs.memory, c.get('user').id, null), id),
      BACKGROUND_CONTEXT
    );

    found(removed, 'Memory not found');

    return c.json(await read(c.get('user').id));
  });

export default memory;
