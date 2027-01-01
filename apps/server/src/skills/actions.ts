import { userDocs } from '@lab/harness';
import {
  SKILL_DESCRIPTION_LENGTH,
  SKILL_INSTRUCTIONS_LENGTH,
  SKILL_NAME_LENGTH,
} from '@lab/protocol/lengths';
import { HTTPException } from 'hono/http-exception';
import { z } from 'zod';

import { handRouted, operation } from '../actions/operation';
import { changeUserDoc, readUserDoc } from '../core/user-docs';
import { found } from '../http/found';
import {
  type SkillChange,
  createSkill,
  deleteSkill,
  updateSkill,
} from './service';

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

  return result.skill;
}

const id = z.string().min(1).describe('The id of the skill.');

const fromList = { id: id.describe('Its code, from `lab skills`') };

const takes = { id: 'skill' };

const fields = z.object({
  description: z
    .string()
    .trim()
    .min(1)
    .max(SKILL_DESCRIPTION_LENGTH)
    .describe('One sentence saying when to use the skill.'),
  instructions: z
    .string()
    .trim()
    .min(1)
    .max(SKILL_INSTRUCTIONS_LENGTH)
    .describe('The full instructions to follow when using the skill.'),
  name: z
    .string()
    .trim()
    .min(1)
    .max(SKILL_NAME_LENGTH)
    .describe('A short name for the skill.'),
});

export async function requireSkill(ownerId: string, skillId: string) {
  const doc = await readUserDoc(userDocs.skills, ownerId);

  const skill = doc?.skills.find((entry) => entry.id === skillId);

  return { ...found(skill, failures.missing[1]) };
}

export const allSkills = z.object({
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

export async function readSkills({ ownerId }: { ownerId: string }) {
  const doc = await readUserDoc(userDocs.skills, ownerId);

  return { skills: [...(doc?.skills ?? [])] };
}

export const skillRead = handRouted({
  effect: 'read',
  name: 'skill_read',
  input: z.object({ id }),
  run: ({ ownerId }, input) => requireSkill(ownerId, input.id),
  say: ({ instructions, name }) => `# ${name}\n\n${instructions}`,
  chats: { unasked: 'It only reads' },
  agents: { asks: false },
  commands: [],
});

export const skillCreate = operation({
  effect: 'change',
  name: 'skill_create',
  input: fields,
  run: async ({ key, ownerId }, input) =>
    saved(
      await changeUserDoc(userDocs.skills, ownerId, (doc) =>
        createSkill(doc, { ...input, id: key.slice(0, 8), now: Date.now() })
      )
    ),
  say: (skill) => `Created the skill [${skill.id}] ${skill.name}.`,
  chats: {
    before: async (_by, { description, instructions, name }) => ({
      approval: {
        request: {
          action: `Save the “${name}” skill`,
          summary: [description, instructions],
        },
        when: 'always',
      },
    }),
    declined: 'The user declined to save this skill.',
    hint: 'This is a new skill; it now also appears in your list of saved skills.',
    note: 'The user approves it first.',
  },
  agents: { asks: false },
  route: {
    answer: readSkills,
    method: 'post',
    path: '/',
    returns: allSkills,
    status: 201,
    summary: 'Create a skill',
  },
  commands: [
    {
      about: 'Teach Lab a skill',
      name: 'skill_create',
      show: () => 'Created the skill',
      takes: {
        name: 'name',
        description: 'description',
        instructions: 'instructions',
      },
    },
  ],
});

export const skillUpdate = operation({
  effect: 'replace',
  name: 'skill_update',
  input: fields.partial().extend({ id }),
  run: async ({ ownerId }, input) =>
    saved(
      await changeUserDoc(userDocs.skills, ownerId, (doc) =>
        updateSkill(doc, { ...input, now: Date.now() })
      )
    ),
  say: (skill) => `Updated the skill [${skill.id}] ${skill.name}.`,
  chats: {
    before: async ({ ownerId }, { id: skillId, ...change }) => {
      const current = await requireSkill(ownerId, skillId);

      return {
        approval: {
          request: {
            action: `Change the “${current.name}” skill`,
            summary: [
              change.name === undefined ? '' : `Name: ${change.name}`,
              change.description === undefined
                ? ''
                : `Description: ${change.description}`,
              change.instructions === undefined
                ? ''
                : `Instructions: ${change.instructions}`,
            ].filter(Boolean),
          },
          when: 'always',
        },
      };
    },
    declined: 'The user declined to change this skill.',
    hint: 'Your list of saved skills now shows this version.',
    note: 'The user approves it first.',
  },
  agents: { asks: false },
  route: {
    answer: readSkills,
    fields: fromList,
    method: 'patch',
    path: '/:id',
    returns: allSkills,
    summary: 'Change a skill',
  },
  commands: [
    {
      about: 'Change when Lab uses a skill',
      name: 'skill_describe',
      show: () => 'Changed the skill',
      takes: { ...takes, description: 'description' },
    },
    {
      about: 'Change what a skill says',
      name: 'skill_edit',
      show: () => 'Changed the skill',
      takes: { ...takes, instructions: 'instructions' },
    },
    {
      about: 'Rename a skill',
      name: 'skill_rename',
      show: () => 'Renamed the skill',
      takes: { ...takes, name: 'name' },
    },
  ],
});

export const skillDelete = operation({
  effect: 'remove',
  name: 'skill_delete',
  input: z.object({ id }),
  run: async ({ ownerId }, input) =>
    found(
      await changeUserDoc(userDocs.skills, ownerId, (doc) =>
        deleteSkill(doc, input.id)
      ),
      failures.missing[1]
    ),
  say: (skill) => `Deleted the skill [${skill.id}] ${skill.name}.`,
  chats: {
    before: async ({ ownerId }, input) => {
      const skill = await requireSkill(ownerId, input.id);

      return {
        approval: {
          request: {
            action: `Delete the “${skill.name}” skill`,
            summary: [skill.description],
          },
          when: 'outside',
        },
        done: skill,
      };
    },
    declined: 'The user declined to delete this skill.',
    note: 'The user approves it first when this chat has read outside content.',
  },
  agents: { asks: 'Ask the user first.' },
  route: {
    answer: readSkills,
    fields: fromList,
    method: 'delete',
    path: '/:id',
    returns: allSkills,
    summary: 'Delete a skill',
  },
  commands: [
    {
      about: 'Delete a skill',
      asks: 'This can’t be undone.',
      name: 'skill_delete',
      show: () => 'Deleted the skill',
      takes,
    },
  ],
});
