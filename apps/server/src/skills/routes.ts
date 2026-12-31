import { userDocs } from '@lab/harness';
import {
  SKILL_DESCRIPTION_LENGTH,
  SKILL_INSTRUCTIONS_LENGTH,
  SKILL_NAME_LENGTH,
} from '@lab/protocol/lengths';
import { Hono } from 'hono';
import { HTTPException } from 'hono/http-exception';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';

import { requireUser } from '../account/auth';
import { changeUserDoc, readUserDoc } from '../core/user-docs';
import { commands } from '../http/command';
import { found } from '../http/found';
import { table } from '../http/table';
import { validator } from '../http/validator';
import {
  type SkillChange,
  createSkill,
  deleteSkill,
  updateSkill,
} from './service';

const fields = z.object({
  description: z
    .string()
    .trim()
    .min(1)
    .max(SKILL_DESCRIPTION_LENGTH)
    .describe('When Lab should use it'),
  instructions: z
    .string()
    .trim()
    .min(1)
    .max(SKILL_INSTRUCTIONS_LENGTH)
    .describe('What Lab should do'),
  name: z
    .string()
    .trim()
    .min(1)
    .max(SKILL_NAME_LENGTH)
    .describe('What to call it'),
});

const keyParam = validator(
  'param',
  z.object({ id: z.string().min(1).describe('Its code, from `lab skills`') })
);

const creation = validator('json', fields);

const change = validator('json', fields.partial());

const failures = {
  duplicate: [409, 'A skill with that name already exists'],
  full: [400, 'Skills are full'],
  missing: [404, 'Skill not found'],
} as const;

function saved(result: SkillChange) {
  if (result.kind !== 'saved') {
    const [status, message] = failures[result.kind];

    throw new HTTPException(status, { message });
  }
}

async function read(ownerId: string) {
  const doc = await readUserDoc(userDocs.skills, ownerId);

  return { skills: [...(doc?.skills ?? [])] };
}

const listed = z.object({
  skills: z.array(
    z.object({ description: z.string(), id: z.string(), name: z.string() })
  ),
});

const skillList = commands('See your skills', listed, {
  about: 'See your skills',
  name: 'skill_list',
  show: ({ skills: own }) =>
    table(
      ['Skill', 'Name', 'When Lab uses it'],
      own.map(({ description, id, name }) => [id, name, description]),
      'No skills yet'
    ),
});

const skillCreation = commands('Create a skill', listed, {
  about: 'Teach Lab a skill',
  name: 'skill_create',
  show: () => 'Created the skill',
  takes: {
    name: 'name',
    description: 'description',
    instructions: 'instructions',
  },
});

const skillDeletion = commands('Delete a skill', listed, {
  about: 'Delete a skill',
  asks: 'This can’t be undone.',
  name: 'skill_delete',
  show: () => 'Deleted the skill',
  takes: { id: 'skill' },
});

const skills = new Hono()
  .use(requireUser)
  .get('/', skillList, async (c) => c.json(await read(c.get('user').id)))
  .post('/', skillCreation, creation, async (c) => {
    const result = await changeUserDoc(
      userDocs.skills,
      c.get('user').id,
      (doc) =>
        createSkill(doc, {
          ...c.req.valid('json'),
          id: randomUUID().slice(0, 8),
          now: Date.now(),
        })
    );

    saved(result);

    return c.json(await read(c.get('user').id), 201);
  })
  .patch('/:id', keyParam, change, async (c) => {
    const result = await changeUserDoc(
      userDocs.skills,
      c.get('user').id,
      (doc) =>
        updateSkill(doc, {
          ...c.req.valid('json'),
          id: c.req.valid('param').id,
          now: Date.now(),
        })
    );

    saved(result);

    return c.json(await read(c.get('user').id));
  })
  .delete('/:id', skillDeletion, keyParam, async (c) => {
    const removed = await changeUserDoc(
      userDocs.skills,
      c.get('user').id,
      (doc) => deleteSkill(doc, c.req.valid('param').id)
    );

    found(removed, 'Skill not found');

    return c.json(await read(c.get('user').id));
  });

export default skills;
