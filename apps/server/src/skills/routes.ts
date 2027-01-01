import { userDocs } from '@lab/harness';
import { Hono } from 'hono';
import { z } from 'zod';

import { requireUser } from '../account/auth';
import { byPerson } from '../actions/action';
import { readUserDoc } from '../core/user-docs';
import { commands } from '../http/command';
import { table } from '../http/table';
import { validator } from '../http/validator';
import { skillCreate, skillDelete, skillUpdate } from './actions';

const keyParam = validator(
  'param',
  z.object({ id: z.string().min(1).describe('Its code, from `lab skills`') })
);

const creation = validator('json', skillCreate.input);

const change = validator('json', skillUpdate.input.omit({ id: true }));

async function read(ownerId: string) {
  const doc = await readUserDoc(userDocs.skills, ownerId);

  return { skills: [...(doc?.skills ?? [])] };
}

const listed = z.object({
  skills: z.array(
    z.object({
      createdAt: z.number(),
      description: z.string(),
      id: z.string(),
      instructions: z.string(),
      name: z.string(),
      updatedAt: z.number(),
    })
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

const skillChange = commands(
  'Change a skill',
  listed,
  {
    about: 'Change when Lab uses a skill',
    name: 'skill_describe',
    show: () => 'Changed the skill',
    takes: { id: 'skill', description: 'description' },
  },
  {
    about: 'Change what a skill says',
    name: 'skill_edit',
    show: () => 'Changed the skill',
    takes: { id: 'skill', instructions: 'instructions' },
  },
  {
    about: 'Rename a skill',
    name: 'skill_rename',
    show: () => 'Renamed the skill',
    takes: { id: 'skill', name: 'name' },
  }
);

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
    const { id } = c.get('user');

    await skillCreate.run(byPerson(id), c.req.valid('json'));

    return c.json(await read(id), 201);
  })
  .patch('/:id', skillChange, keyParam, change, async (c) => {
    const { id } = c.get('user');

    await skillUpdate.run(byPerson(id), {
      ...c.req.valid('json'),
      ...c.req.valid('param'),
    });

    return c.json(await read(id));
  })
  .delete('/:id', skillDeletion, keyParam, async (c) => {
    const { id } = c.get('user');

    await skillDelete.run(byPerson(id), c.req.valid('param'));

    return c.json(await read(id));
  });

export default skills;
