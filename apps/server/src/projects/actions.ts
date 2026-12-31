import {
  PROJECT_INSTRUCTIONS_LENGTH,
  PROJECT_NAME_LENGTH,
} from '@lab/protocol/lengths';
import { HTTPException } from 'hono/http-exception';
import { z } from 'zod';

import { action } from '../actions/action';
import { found } from '../http/found';
import { plainText } from '../http/validator';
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

export const FILE_MISSING = 'File not found';

const id = z.number().int().min(1).describe('The project id.');

const name = plainText
  .trim()
  .min(1)
  .max(PROJECT_NAME_LENGTH)
  .describe('The project name.');

function line({ id: projectId, name: called }: Pick<Project, 'id' | 'name'>) {
  return `[${projectId}] ${called}`;
}

export async function requireProject(ownerId: string, projectId: number) {
  return found(await findProject(ownerId, projectId), MISSING);
}

export async function requireFile(
  ownerId: string,
  projectId: number,
  fileId: number
) {
  const project = await requireProject(ownerId, projectId);

  const file = (await listFiles(projectId)).find(
    (entry) => entry.id === fileId
  );

  return {
    file: { id: fileId, name: found(file, FILE_MISSING).name },
    project,
  };
}

export const projectList = action({
  effect: 'read',
  name: 'project_list',
  input: z.object({}),
  run: async ({ ownerId }) => {
    const projects = await listProjects(ownerId);

    return { count: projects.length, projects };
  },
  say: ({ projects }) => projects.map(line).join('\n') || 'No projects yet.',
});

export const projectCreate = action({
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
});

export const projectUpdate = action({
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
});

export const projectDelete = action({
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
});

export const projectFileList = action({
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
});

export const projectFileDelete = action({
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
});
