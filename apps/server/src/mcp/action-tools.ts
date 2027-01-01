import { mcpDescriptions, userDocs } from '@lab/harness';
import { z } from 'zod';

import { byPerson } from '../actions/action';
import { readUserDoc } from '../core/user-docs';
import { listMemories } from '../memory/service';
import {
  projectDelete,
  projectFileList,
  requireProject,
} from '../projects/actions';
import { operations } from './operations';
import { tool } from './tool';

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

export const actionTools = [
  memoryList,
  projectRead,
  ...operations.flatMap((offered) => offered.tool ?? []),
  skillList,
];
