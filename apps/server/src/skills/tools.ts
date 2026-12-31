import { defineExtension, section } from '@earendil-works/pi-durable';
import { userDocs, templates } from '@lab/harness';

import { agentTool } from '../actions/agent-tool';
import { requireOwner } from '../core/records';
import {
  requireSkill,
  skillCreate,
  skillDelete,
  skillRead,
  skillUpdate,
} from './actions';

const creating = agentTool(skillCreate, {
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
});

const changing = agentTool(skillUpdate, {
  before: async ({ ownerId }, { id, ...change }) => {
    const current = await requireSkill(ownerId, id);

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
});

const deleting = agentTool(skillDelete, {
  before: async ({ ownerId }, { id }) => {
    const skill = await requireSkill(ownerId, id);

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

      return templates.skills({ skills: doc?.skills ?? [] });
    }),
  ],
  tools: [creating, deleting, agentTool(skillRead), changing],
});
