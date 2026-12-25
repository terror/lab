import { defineExtension, section } from '@earendil-works/pi-durable';
import {
  obj,
  opt,
  str,
  type Approval,
  type Skill,
  failure,
  once,
  readTool,
  requestApproval,
  text,
  userDocs,
  waitingTool,
} from '@lab/harness';
import { randomUUID } from 'node:crypto';

import { requireOwner } from '../core/records';
import {
  SKILL_DESCRIPTION_LENGTH,
  SKILL_INSTRUCTIONS_LENGTH,
  SKILL_LIMIT,
  SKILL_NAME_LENGTH,
} from '../lengths';
import { approve } from '../memory/outside';
import {
  type SkillChange,
  createSkill,
  deleteSkill,
  updateSkill,
} from './service';

const failures = {
  duplicate: 'A skill with that name already exists. Pick another name.',
  full: `Skills are full (${SKILL_LIMIT}). Ask the user which skill to delete.`,
  missing: 'No skill has that id.',
};

const notes = {
  Created:
    'This is a new skill; it now also appears in your list of saved skills.',
  Updated: 'Your list of saved skills now shows this version.',
};

function result(
  change: SkillChange,
  verb: keyof typeof notes,
  approval: Approval
) {
  if (change.kind !== 'saved') {
    return failure(failures[change.kind], { approval });
  }

  const { skill } = change;

  return {
    details: { ...skill, approval },
    output: text(
      `${verb} the skill [${skill.id}] ${skill.name}.\n\n${notes[verb]}`
    ),
  };
}

function render(saved: readonly Skill[]) {
  const lines = [
    'Skills are reusable instructions the user has saved. When a request matches a skill, read it with skill_read and follow its instructions. Create, update, or delete skills with skill_create, skill_update, and skill_delete when the user asks.',
  ];

  if (saved.length > 0) {
    lines.push(
      'Saved skills, with their ids:',
      ...saved.map(
        ({ description, id, name }) => `- [${id}] ${name}: ${description}`
      )
    );
  }

  return lines.join('\n');
}

const name = str({
  description: 'A short name for the skill.',
  maxLength: SKILL_NAME_LENGTH,
  minLength: 1,
});

const description = str({
  description: 'One sentence saying when to use the skill.',
  maxLength: SKILL_DESCRIPTION_LENGTH,
  minLength: 1,
});

const instructions = str({
  description: 'The full instructions to follow when using the skill.',
  maxLength: SKILL_INSTRUCTIONS_LENGTH,
  minLength: 1,
});

const id = str({ description: 'The id of the skill.' });

const skillRead = readTool({
  name: 'skill_read',
  description:
    "Read a saved skill's full instructions. Read a skill before following it.",
  parameters: obj({ id }),
  execute: async (args, api, context) => {
    const doc = await api.snapshot(
      userDocs.skills,
      await requireOwner(api.conversationId),
      context
    );

    const skill = doc?.skills.find((entry) => entry.id === args.id);

    if (!skill) {
      return failure(failures.missing);
    }

    return {
      details: skill,
      output: text(`# ${skill.name}\n\n${skill.instructions}`),
    };
  },
});

const skillCreate = waitingTool({
  name: 'skill_create',
  trims: ['description', 'instructions', 'name'],
  description:
    'Save a new skill: reusable instructions to follow whenever a matching request comes up. Use it when the user asks you to create or save a skill. The user approves it first.',
  parameters: obj({ description, instructions, name }),
  execute: async (fields, api, context) => {
    const { approval, approved } = await requestApproval(api, context, {
      action: `Save the “${fields.name}” skill`,
      summary: [fields.description, fields.instructions],
    });

    if (!approved) {
      return {
        details: { approval },
        output: text('The user declined to save this skill.'),
      };
    }

    const skillId = await api.memo('id', randomUUID().slice(0, 8), context);

    const key = await requireOwner(api.conversationId);

    const change = await api.commit(
      async (tx) =>
        createSkill(await tx.doc(userDocs.skills, key, null), {
          ...fields,
          id: skillId,
          now: api.now(),
        }),
      context
    );

    return result(change, 'Created', approval);
  },
});

const skillUpdate = waitingTool({
  name: 'skill_update',
  trims: ['description', 'instructions', 'name'],
  description:
    "Change a saved skill's name, description, or instructions. Only the fields you pass change. The user approves it first.",
  parameters: obj({
    description: opt(description),
    id,
    instructions: opt(instructions),
    name: opt(name),
  }),
  execute: async (fields, api, context) => {
    const key = await requireOwner(api.conversationId);

    const current = (
      await api.snapshot(userDocs.skills, key, context)
    )?.skills.find((skill) => skill.id === fields.id);

    if (!current) {
      return failure(failures.missing);
    }

    const { approval, approved } = await requestApproval(api, context, {
      action: `Change the “${current.name}” skill`,
      summary: [
        fields.name === undefined ? '' : `Name: ${fields.name}`,
        fields.description === undefined
          ? ''
          : `Description: ${fields.description}`,
        fields.instructions === undefined
          ? ''
          : `Instructions: ${fields.instructions}`,
      ].filter(Boolean),
    });

    if (!approved) {
      return {
        details: { approval },
        output: text('The user declined to change this skill.'),
      };
    }

    const change = await api.commit(
      async (tx) =>
        updateSkill(await tx.doc(userDocs.skills, key, null), {
          ...fields,
          now: api.now(),
        }),
      context
    );

    return result(change, 'Updated', approval);
  },
});

const skillDelete = waitingTool({
  name: 'skill_delete',
  description:
    'Delete a saved skill. Use it when the user asks to remove one. The user approves it first when this chat has read outside content.',
  parameters: obj({ id }),
  execute: async (args, api, context) => {
    const key = await requireOwner(api.conversationId);

    const skill = await once(
      api,
      'skill',
      context,
      async () =>
        (await api.snapshot(userDocs.skills, key, context))?.skills.find(
          (entry) => entry.id === args.id
        ) ?? null
    );

    if (!skill) {
      return failure(failures.missing);
    }

    const { approval, approved } = await approve(api, context, {
      action: `Delete the “${skill.name}” skill`,
      summary: [skill.description],
    });

    if (!approved) {
      return {
        details: { approval },
        output: text('The user declined to delete this skill.'),
      };
    }

    await api.commit(async (tx) => {
      deleteSkill(await tx.doc(userDocs.skills, key, null), skill.id);
    }, context);

    return {
      details: { ...skill, approval },
      output: text(`Deleted the skill [${skill.id}] ${skill.name}.`),
    };
  },
});

export const skills = defineExtension({
  name: 'lab.skills',
  sections: [
    section('skills', async ({ conversationId, read }, context) => {
      const doc = await read.snapshot(
        userDocs.skills,
        await requireOwner(conversationId),
        context
      );

      return render(doc?.skills ?? []);
    }),
  ],
  tools: [skillCreate, skillDelete, skillRead, skillUpdate],
});
