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

import { requireMember } from '../account/members';
import { changeUserDoc, readUserDoc } from '../core/user-docs';
import { found } from '../http/found';
import { keyParam, validator } from '../http/validator';
import {
  type SkillChange,
  createSkill,
  deleteSkill,
  updateSkill,
} from './service';

const fields = z.object({
  description: z.string().trim().min(1).max(SKILL_DESCRIPTION_LENGTH),
  instructions: z.string().trim().min(1).max(SKILL_INSTRUCTIONS_LENGTH),
  name: z.string().trim().min(1).max(SKILL_NAME_LENGTH),
});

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

const skills = new Hono()
  .use(requireMember)
  .get('/', async (c) => c.json(await read(c.get('user').id)))
  .post('/', creation, async (c) => {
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
  .delete('/:id', keyParam, async (c) => {
    const removed = await changeUserDoc(
      userDocs.skills,
      c.get('user').id,
      (doc) => deleteSkill(doc, c.req.valid('param').id)
    );

    found(removed, 'Skill not found');

    return c.json(await read(c.get('user').id));
  });

export default skills;
