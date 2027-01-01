import { type MemoryState, userDocs } from '@lab/harness';
import { INSTRUCTIONS_LENGTH, MEMORY_LIMIT } from '@lab/protocol/lengths';
import { Hono } from 'hono';
import { HTTPException } from 'hono/http-exception';
import { z } from 'zod';

import { requireUser } from '../account/auth';
import { byPerson } from '../actions/action';
import { toConversationId } from '../core/ids';
import { changeUserDoc, readUserDoc } from '../core/user-docs';
import { commands } from '../http/command';
import { found } from '../http/found';
import { table } from '../http/table';
import { positiveId, validator } from '../http/validator';
import { findProject } from '../projects/service';
import {
  FULL,
  factDetails,
  factText,
  memoryAdd,
  memoryUpdate,
} from './actions';
import {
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

async function changeMerges(
  ownerId: string,
  change: (doc: MemoryState) => void
) {
  const changed = await changeUserDoc(userDocs.memory, ownerId, (doc) => {
    const merged = listMerges(doc).length > 0;

    if (merged) {
      change(doc);
    }

    return merged;
  });

  found(changed || undefined, 'Lab hasn’t merged any memories');
}

const settings = validator(
  'json',
  z.object({
    instructions: z
      .string()
      .max(INSTRUCTIONS_LENGTH)
      .optional()
      .describe('What Lab should know in every chat'),
    referenceChats: z.boolean().optional(),
  })
);

const keyParam = validator(
  'param',
  z.object({ id: z.string().min(1).describe('Its code, from `lab memory`') })
);

const addition = validator(
  'json',
  z.object({
    chatId: positiveId.optional(),
    details: factDetails,
    projectId: positiveId.optional(),
    text: factText,
  })
);

const content = validator(
  'json',
  z.object({ details: factDetails, text: factText })
);

const record = z.object({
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

const restoration = validator(
  'json',
  z.object({
    from: z.array(record).max(MEMORY_LIMIT).optional(),
    memory: record,
  })
);

const words = {
  ignores: 'Lab doesn’t look at your other chats',
  uses: 'Lab can look at your other chats',
};

const everything = z.object({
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

const memoryList = commands('See what Lab remembers', everything, {
  about: 'See what Lab remembers about you',
  name: 'memory_list',
  show: ({ instructions, memories, merges, referenceChats }) =>
    [
      table(
        ['Memory', 'Project', 'What it says'],
        memories.map(({ id, project, text }) => [
          id,
          project?.name ?? '',
          text,
        ]),
        'Lab doesn’t remember anything yet'
      ),
      ...(merges.length > 0
        ? [
            [
              'Lab merged some memories. Use `lab memory keep-merged` or `lab memory undo-merged`:',
              ...merges.map(
                ({ from, text }) => `${from.join(' + ')} → ${text}`
              ),
            ].join('\n'),
          ]
        : []),
      referenceChats ? words.uses : words.ignores,
      ...(instructions ? [`Your instructions:\n${instructions}`] : []),
    ].join('\n\n'),
});

const memoryAddition = commands('Add a memory', everything, {
  about: 'Have Lab remember something',
  name: 'memory_add',
  show: () => 'Remembered it',
  takes: { text: 'text' },
});

const memoryChange = commands('Change a memory', everything, {
  about: 'Change what a memory says',
  name: 'memory_edit',
  show: () => 'Changed the memory',
  takes: { id: 'memory', text: 'text' },
});

const memoryDeletion = commands(
  'Forget a memory',
  everything.extend({
    forgotten: z.object({ from: z.array(record).optional(), memory: record }),
  }),
  {
    about: 'Have Lab forget something',
    asks: 'This can’t be undone.',
    name: 'memory_forget',
    show: () => 'Forgot it',
    takes: { id: 'memory' },
  }
);

const mergesKeeping = commands('Keep merged memories', everything, {
  about: 'Keep the memories Lab merged',
  name: 'memory_keep_merged',
  show: () => 'Kept the merged memories',
});

const mergesUndoing = commands('Undo merged memories', everything, {
  about: 'Bring back the memories Lab merged',
  name: 'memory_undo_merged',
  show: () => 'Brought back the memories from before Lab merged them',
});

const memorySettings = commands(
  'Change what Lab knows in every chat',
  everything,
  {
    about: 'Clear what Lab knows in every chat',
    asks: 'Your instructions will be deleted. This can’t be undone.',
    name: 'memory_clear_instructions',
    set: { instructions: '' },
    show: () => 'Cleared your instructions',
  },
  {
    about: 'Stop Lab from looking at your other chats',
    name: 'memory_ignore_chats',
    set: { referenceChats: false },
    show: () => words.ignores,
  },
  {
    about: 'Set what Lab should know in every chat',
    name: 'memory_instruct',
    show: () => 'Changed your instructions',
    takes: { instructions: 'instructions' },
  },
  {
    about: 'Let Lab look at your other chats',
    name: 'memory_use_chats',
    set: { referenceChats: true },
    show: () => words.uses,
  }
);

const memory = new Hono()
  .use(requireUser)
  .get('/', memoryList, async (c) => c.json(await read(c.get('user').id)))
  .patch('/', memorySettings, settings, async (c) => {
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
  .post('/', memoryAddition, addition, async (c) => {
    const { id } = c.get('user');

    const { chatId, projectId, ...fact } = c.req.valid('json');

    await memoryAdd.run(
      {
        ...byPerson(id),
        ...(chatId !== undefined && { chatId: toConversationId(chatId) }),
      },
      { ...fact, project_id: projectId }
    );

    return c.json(await read(id), 201);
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
      throw new HTTPException(400, { message: FULL });
    }

    return c.json(await read(c.get('user').id));
  })
  .post('/merges/undo', mergesUndoing, async (c) => {
    await changeMerges(c.get('user').id, (doc) => undoMerges(doc, Date.now()));

    return c.json(await read(c.get('user').id));
  })
  .delete('/merges', mergesKeeping, async (c) => {
    await changeMerges(c.get('user').id, keepMerges);

    return c.json(await read(c.get('user').id));
  })
  .patch('/:id', memoryChange, keyParam, content, async (c) => {
    const { id } = c.get('user');

    await memoryUpdate.run(byPerson(id), {
      ...c.req.valid('json'),
      ...c.req.valid('param'),
    });

    return c.json(await read(id));
  })
  .delete('/:id', memoryDeletion, keyParam, async (c) => {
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
