import {
  PROJECT_INSTRUCTIONS_LENGTH,
  PROJECT_NAME_LENGTH,
} from '@lab/protocol/lengths';
import { HTTPException } from 'hono/http-exception';
import { z } from 'zod';

import { handRouted, operation } from '../actions/operation';
import { found } from '../http/found';
import { plainText, positiveId } from '../http/validator';
import { listFiles, ownedFiles, removeFile } from './files';
import {
  type Project,
  createProject,
  findProject,
  listProjects,
  projectLimitMessage,
  trashProject,
  updateProject,
} from './service';

export const MISSING = 'Project not found';

const FILE_MISSING = 'File not found';

const id = z.number().int().min(1).describe('The project id.');

const name = plainText
  .trim()
  .min(1)
  .max(PROJECT_NAME_LENGTH)
  .describe('The project name.');

export const projectNumber = positiveId.describe(
  'Number of the project, from `lab projects`'
);

export const takes = { id: 'project' };

const oneProject = z.object({
  project: z.object({
    id: z.number(),
    instructions: z.string(),
    name: z.string(),
  }),
});

function line({ id: projectId, name: called }: Pick<Project, 'id' | 'name'>) {
  return `[${projectId}] ${called}`;
}

export async function requireProject(ownerId: string, projectId: number) {
  return found(await findProject(ownerId, projectId), MISSING);
}

async function requireFile(ownerId: string, projectId: number, fileId: number) {
  const project = await requireProject(ownerId, projectId);

  const file = (await listFiles(projectId)).find(
    (entry) => entry.id === fileId
  );

  return {
    file: { id: fileId, name: found(file, FILE_MISSING).name },
    project,
  };
}

export const projectList = handRouted({
  effect: 'read',
  name: 'project_list',
  input: z.object({}),
  run: async ({ ownerId }) => {
    const projects = await listProjects(ownerId);

    return { count: projects.length, projects };
  },
  say: ({ projects }) => projects.map(line).join('\n') || 'No projects yet.',
  chats: { unasked: 'It only reads' },
  agents: { asks: false },
  commands: [{ name: 'project_list' }],
});

export const projectCreate = operation({
  effect: 'change',
  name: 'project_create',
  input: z.object({ name }),
  run: async ({ ownerId }, input) => {
    const project = await createProject(ownerId, input.name);

    if (!project) {
      throw new HTTPException(400, { message: projectLimitMessage });
    }

    return { project };
  },
  say: ({ project }) => `Created the new project ${line(project)}.`,
  chats: {
    before: async (_by, input) => ({
      approval: {
        request: { action: 'Create a project', summary: [input.name] },
        when: 'outside',
      },
    }),
    declined: 'The user declined to create this project.',
  },
  agents: { asks: false },
  route: {
    method: 'post',
    path: '/',
    returns: oneProject,
    status: 201,
    summary: 'Create a project',
  },
  commands: [
    {
      about: 'Create a project',
      name: 'project_create',
      show: ({ project }) => `Created project ${project.id}, ${project.name}`,
      takes: { name: 'name' },
    },
  ],
});

export const projectUpdate = operation({
  effect: 'replace',
  name: 'project_update',
  input: z.object({
    id,
    instructions: plainText
      .max(PROJECT_INSTRUCTIONS_LENGTH)
      .optional()
      .describe(
        'The full new instructions. Pass an empty string to clear them.'
      ),
    name: name.optional(),
  }),
  run: async ({ ownerId }, { id: projectId, ...change }) => {
    if (change.instructions === undefined && change.name === undefined) {
      throw new HTTPException(400, {
        message: 'Pass a name or instructions to change',
      });
    }

    return {
      project: found(await updateProject(ownerId, projectId, change), MISSING),
    };
  },
  say: ({ project }) => `Updated the project ${line(project)}.`,
  chats: {
    before: async ({ ownerId }, { id: projectId, ...change }) => {
      if (change.instructions === undefined && change.name === undefined) {
        return {};
      }

      const project = await requireProject(ownerId, projectId);

      if (change.instructions === undefined) {
        return {
          approval: {
            request: {
              action: `Rename the “${project.name}” project`,
              summary: [`Name: ${change.name}`],
            },
            when: 'outside',
          },
        };
      }

      return {
        approval: {
          request: {
            action: `Change the instructions of the “${project.name}” project`,
            summary: [
              change.instructions || 'No instructions.',
              change.name === undefined ? '' : `Name: ${change.name}`,
            ].filter(Boolean),
          },
          when: 'always',
        },
      };
    },
    declined: 'The user declined to change this project.',
    note: 'The user approves new instructions first.',
  },
  agents: { asks: 'Ask the user before you change the instructions.' },
  route: {
    fields: { id: projectNumber },
    method: 'patch',
    path: '/:id',
    returns: oneProject,
    summary: 'Change a project',
  },
  commands: [
    {
      about: 'Set what Lab should know in a project’s chats',
      name: 'project_instruct',
      show: ({ project }) => `Saved the instructions of ${project.name}`,
      takes: { ...takes, instructions: 'instructions' },
    },
    {
      about: 'Rename a project',
      name: 'project_rename',
      show: ({ project }) => `Renamed project ${project.id} to ${project.name}`,
      takes: { ...takes, name: 'name' },
    },
  ],
});

export const projectDelete = operation({
  effect: 'remove',
  name: 'project_delete',
  input: z.object({ id }),
  run: async ({ chatId, ownerId }, { id: projectId }) => {
    const project = await requireProject(ownerId, projectId);

    const chats = found(
      await trashProject(ownerId, projectId, { running: chatId }),
      MISSING
    );

    return { chats: chats.length, project };
  },
  say: ({ project }) =>
    `Moved project ${project.id} and its chats to the Trash.`,
  chats: {
    before: async ({ ownerId }, { id: projectId }) => ({
      done: { project: await requireProject(ownerId, projectId) },
    }),
    unasked: 'It can be put back from the Trash',
  },
  agents: { asks: 'Ask the user first.' },
  route: {
    fields: { id: projectNumber },
    method: 'delete',
    path: '/:id',
    returns: z.undefined(),
    summary: 'Move a project to the Trash',
  },
  commands: [
    {
      about: 'Move a project and its chats to the Trash',
      name: 'project_delete',
      show: (_, { id: projectId }) => `Moved project ${projectId} to the Trash`,
      takes,
    },
  ],
});

export const projectFileList = handRouted({
  effect: 'read',
  name: 'project_file_list',
  input: z.object({ project_id: id }),
  run: async ({ ownerId }, { project_id }) => {
    const files = found(await ownedFiles(ownerId, project_id), MISSING);

    return {
      count: files.length,
      files: files.map(({ id: fileId, name: called, size }) => ({
        id: fileId,
        name: called,
        size,
      })),
    };
  },
  say: ({ files }) =>
    files
      .map(({ id: fileId, name: called, size }) =>
        size === undefined
          ? `[${fileId}] ${called}`
          : `[${fileId}] ${called} (${size} bytes)`
      )
      .join('\n') || 'The project has no files.',
  chats: { unasked: 'It only reads' },
  agents: { asks: false },
  commands: [{ name: 'project_files' }],
});

export const projectFileDelete = handRouted({
  effect: 'remove',
  name: 'project_file_delete',
  input: z.object({
    id: z.number().int().min(1).describe('The file id.'),
    project_id: id,
  }),
  run: async ({ ownerId }, { id: fileId, project_id }) => {
    const details = await requireFile(ownerId, project_id, fileId);

    found(await removeFile(ownerId, project_id, fileId), FILE_MISSING);

    return details;
  },
  say: ({ file, project }) =>
    `Deleted [${file.id}] ${file.name} from "${project.name}".`,
  chats: {
    before: async ({ ownerId }, { id: fileId, project_id }) => {
      const done = await requireFile(ownerId, project_id, fileId);

      return {
        approval: {
          request: {
            action: `Delete “${done.file.name}” from the “${done.project.name}” project`,
            summary: [
              'Chats in the project can’t read it any more. This can’t be undone.',
            ],
          },
          when: 'always',
        },
        done,
      };
    },
    declined: 'The user declined to delete this file.',
    gone: FILE_MISSING,
    note: 'The user approves it first.',
  },
  agents: { asks: 'Ask the user first.' },
  commands: [{ name: 'project_delete_file' }],
});
