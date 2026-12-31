import { descriptions, mcpDescriptions, userDocs } from '@lab/harness';
import type { ToolDetails } from '@lab/protocol/details';
import { z } from 'zod';

import {
  type Action,
  type ActionName,
  type Effect,
  byPerson,
} from '../actions/action';
import { chatDelete, chatMove, chatPin, chatRename } from '../chats/actions';
import { readUserDoc } from '../core/user-docs';
import { checkRate } from '../http/limits';
import {
  memoryAdd,
  memoryForget,
  memoryRead,
  memoryUpdate,
} from '../memory/actions';
import { listMemories } from '../memory/service';
import {
  projectCreate,
  projectDelete,
  projectFileDelete,
  projectFileList,
  projectList,
  projectUpdate,
  requireProject,
} from '../projects/actions';
import {
  scheduleDelete,
  scheduleList,
  scheduleRun,
  scheduleUpdate,
} from '../schedules/actions';
import {
  skillCreate,
  skillDelete,
  skillRead,
  skillUpdate,
} from '../skills/actions';
import { trashList, trashPurge, trashRestore } from '../trash/actions';
import { controllingTool } from './tool';

const hints: Record<
  Effect,
  { destructiveHint: boolean; readOnlyHint: boolean }
> = {
  change: { destructiveHint: false, readOnlyHint: false },
  read: { destructiveHint: false, readOnlyHint: true },
  remove: { destructiveHint: true, readOnlyHint: false },
  replace: { destructiveHint: true, readOnlyHint: false },
};

function actionTool<
  Name extends ActionName,
  Input extends z.ZodObject,
  Details extends ToolDetails<Name>,
>(
  { effect, input, limit, name, run, say }: Action<Name, Input, Details>,
  about = descriptions[name]
) {
  return controllingTool({
    annotations: hints[effect],
    description: effect === 'remove' ? `${about} Ask the user first.` : about,
    input,
    name,
    run: async ({ user }, given) => {
      if (limit) {
        checkRate(limit, user.id);
      }

      const by = byPerson(user.id);

      return say(await run(by, given), by);
    },
  });
}

const memoryList = controllingTool({
  annotations: hints.read,
  description: mcpDescriptions.memoryList,
  input: z.object({}),
  name: 'memory_list',
  run: async ({ user }) => {
    const doc = await readUserDoc(userDocs.memory, user.id);

    const memories = await listMemories(user.id, doc?.memories ?? []);

    return [
      memories
        .map(
          ({ id, project, text }) =>
            `[${id}] ${text}${project ? ` (only in the project ${project.name})` : ''}`
        )
        .join('\n') || 'No memories yet.',
      doc?.instructions
        ? `Instructions for every chat:\n${doc.instructions}`
        : 'No instructions for every chat.',
      doc?.referenceChats
        ? 'Lab can look at the user’s other chats.'
        : 'Lab doesn’t look at the user’s other chats.',
    ].join('\n\n');
  },
});

const projectRead = controllingTool({
  annotations: hints.read,
  description: mcpDescriptions.projectRead,
  input: projectDelete.input,
  name: 'project_read',
  run: async ({ user }, { id }) => {
    const { instructions, name } = await requireProject(user.id, id);

    const files = await projectFileList.run(byPerson(user.id), {
      project_id: id,
    });

    return [
      `[${id}] ${name}`,
      instructions || 'No instructions.',
      `Files: ${files.files.map((file) => `[${file.id}] ${file.name}`).join(', ') || 'none'}`,
    ].join('\n\n');
  },
});

const skillList = controllingTool({
  annotations: hints.read,
  description: mcpDescriptions.skillList,
  input: z.object({}),
  name: 'skill_list',
  run: async ({ user }) => {
    const doc = await readUserDoc(userDocs.skills, user.id);

    return (
      (doc?.skills ?? [])
        .map(({ description, id, name }) => `[${id}] ${name}: ${description}`)
        .join('\n') || 'No skills yet.'
    );
  },
});

const { chat_id } = chatDelete.input.shape;

export const actionTools = [
  actionTool(chatDelete),
  actionTool({ ...chatMove, input: chatMove.input.extend({ chat_id }) }),
  actionTool({ ...chatPin, input: chatPin.input.extend({ chat_id }) }),
  actionTool({ ...chatRename, input: chatRename.input.extend({ chat_id }) }),
  actionTool(memoryAdd),
  actionTool(memoryForget),
  memoryList,
  actionTool(memoryRead),
  actionTool(memoryUpdate),
  actionTool(projectCreate),
  actionTool(projectDelete),
  actionTool(projectFileDelete),
  actionTool(projectFileList),
  actionTool(projectList),
  projectRead,
  actionTool(projectUpdate),
  actionTool(scheduleDelete),
  actionTool(scheduleList),
  actionTool({ ...scheduleRun, limit: 'agentMessages' }),
  actionTool(
    {
      ...scheduleUpdate,
      input: scheduleUpdate.input.pick({
        enabled: true,
        id: true,
        quiet: true,
        title: true,
      }),
    },
    mcpDescriptions.scheduleUpdate
  ),
  actionTool(skillCreate),
  actionTool(skillDelete),
  skillList,
  actionTool(skillRead),
  actionTool(skillUpdate),
  actionTool(trashList),
  actionTool(trashPurge),
  actionTool(trashRestore),
];
