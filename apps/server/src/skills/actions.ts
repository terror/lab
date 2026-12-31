import { userDocs } from '@lab/harness';
import {
  SKILL_DESCRIPTION_LENGTH,
  SKILL_INSTRUCTIONS_LENGTH,
  SKILL_NAME_LENGTH,
} from '@lab/protocol/lengths';
import { HTTPException } from 'hono/http-exception';
import { z } from 'zod';

import { action } from '../actions/action';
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

export const skillRead = action({
  name: 'skill_read',
  input: z.object({ id }),
  run: ({ ownerId }, input) => requireSkill(ownerId, input.id),
  say: ({ instructions, name }) => `# ${name}\n\n${instructions}`,
});

export const skillCreate = action({
  name: 'skill_create',
  input: fields,
  run: async ({ key, ownerId }, input) =>
    saved(
      await changeUserDoc(userDocs.skills, ownerId, (doc) =>
        createSkill(doc, { ...input, id: key.slice(0, 8), now: Date.now() })
      )
    ),
  say: (skill) =>
    `Created the skill [${skill.id}] ${skill.name}.\n\nThis is a new skill; it now also appears in your list of saved skills.`,
});

export const skillUpdate = action({
  name: 'skill_update',
  input: fields.partial().extend({ id }),
  run: async ({ ownerId }, input) =>
    saved(
      await changeUserDoc(userDocs.skills, ownerId, (doc) =>
        updateSkill(doc, { ...input, now: Date.now() })
      )
    ),
  say: (skill) =>
    `Updated the skill [${skill.id}] ${skill.name}.\n\nYour list of saved skills now shows this version.`,
});

export const skillDelete = action({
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
});
