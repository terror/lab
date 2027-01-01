import { Hono } from 'hono';

import { requireUser } from '../account/auth';
import { routed } from '../actions/route';
import { commands } from '../http/command';
import { table } from '../http/table';
import {
  allSkills,
  readSkills,
  skillCreate,
  skillDelete,
  skillUpdate,
} from './actions';

const skillList = commands('See your skills', allSkills, {
  about: 'See your skills',
  name: 'skill_list',
  show: ({ skills: own }) =>
    table(
      ['Skill', 'Name', 'When Lab uses it'],
      own.map(({ description, id, name }) => [id, name, description]),
      'No skills yet'
    ),
});

const skills = new Hono()
  .use(requireUser)
  .get('/', skillList, async (c) =>
    c.json(await readSkills({ ownerId: c.get('user').id }))
  )
  .route('/', routed(skillCreate))
  .route('/', routed(skillUpdate))
  .route('/', routed(skillDelete));

export default skills;
