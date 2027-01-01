import { descriptions, mcpDescriptions, userDocs } from '@lab/harness';
import type { ToolDetails } from '@lab/protocol/details';
import { z } from 'zod';

import { type Action, type ActionName, byPerson } from '../actions/action';
import { chatDelete, chatMove, chatPin, chatRename } from '../chats/actions';
import type { Bucket } from '../core/rate';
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
import { tool } from './tool';

function actionTool<
  Name extends ActionName,
  Input extends z.ZodObject,
  Details extends ToolDetails<Name>,
>(
  { effect, input, name, run, say }: Action<Name, Input, Details>,
  {
    about = descriptions[name],
    asks = effect === 'remove' ? 'Ask the user first.' : undefined,
    limit,
  }: { about?: string; asks?: string; limit?: Bucket } = {}
) {
  return tool({
    description: asks ? `${about} ${asks}` : about,
    effect,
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

const memoryList = tool({
  effect: 'read',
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

const projectRead = tool({
  effect: 'read',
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

const skillList = tool({
  effect: 'read',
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
  actionTool(projectUpdate, {
    asks: 'Ask the user before you change the instructions.',
  }),
  actionTool(scheduleDelete),
  actionTool(scheduleList),
  actionTool(scheduleRun, {
    asks: 'Ask the user first.',
    limit: 'agentMessages',
  }),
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
    {
      about: mcpDescriptions.scheduleUpdate,
      asks: 'Ask the user before you resume one.',
    }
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
