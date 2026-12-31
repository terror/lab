import {
  PROJECT_INSTRUCTIONS_LENGTH,
  PROJECT_NAME_LENGTH,
} from '@lab/protocol/lengths';
import { MAX_ATTACHMENT_TEXT } from '@lab/protocol/schemas';
import { Hono } from 'hono';
import { HTTPException } from 'hono/http-exception';
import { z } from 'zod';

import { requireUser } from '../account/auth';
import { commands } from '../http/command';
import { found } from '../http/found';
import { table } from '../http/table';
import {
  BODY_BYTES,
  plainText,
  positiveId,
  validator,
} from '../http/validator';
import { addFile, ownedFiles, removeFile } from './files';
import { listOverviews } from './overview';
import {
  createProject,
  projectLimitMessage,
  trashProject,
  updateProject,
} from './service';

const name = plainText
  .trim()
  .min(1)
  .max(PROJECT_NAME_LENGTH)
  .describe('What to call it');

const projectId = positiveId.describe(
  'Number of the project, from `lab projects`'
);

const idParam = validator('param', z.object({ id: projectId }));

const naming = validator('json', z.object({ name }));

const change = validator(
  'json',
  z
    .object({
      instructions: plainText
        .max(PROJECT_INSTRUCTIONS_LENGTH)
        .optional()
        .describe('What Lab should know in its chats'),
      name: name.optional(),
    })
    .refine(
      (value) => value.instructions !== undefined || value.name !== undefined,
      'Nothing to change'
    )
);

const BYTES_PER_CHAR = 6;

const adding = validator(
  'json',
  z.object({
    name: plainText
      .transform((value) => value.replaceAll(/\s+/g, ' ').trim())
      .pipe(z.string().min(1).max(200)),
    text: z
      .string()
      .min(1)
      .max(MAX_ATTACHMENT_TEXT)
      .refine((value) => !value.includes('\0'), 'Files must be text'),
    uploadId: z.uuid().optional(),
  }),
  BYTES_PER_CHAR * MAX_ATTACHMENT_TEXT + BODY_BYTES
);

const fileParam = validator(
  'param',
  z.object({
    fileId: positiveId.describe(
      'Number of the file, from `lab projects files`'
    ),
    id: projectId,
  })
);

const takes = { id: 'project' };

const oneProject = z.object({
  project: z.object({ id: z.number(), name: z.string() }),
});

const projectList = commands(
  'See your projects',
  z.object({
    projects: z.array(
      z.object({
        chats: z.number(),
        files: z.number(),
        id: z.number(),
        memories: z.number(),
        name: z.string(),
      })
    ),
  }),
  {
    about: 'See your projects',
    name: 'project_list',
    show: ({ projects: listed }) =>
      table(
        ['Project', 'Name', 'Chats', 'Files', 'Memories'],
        listed.map((project) => [
          String(project.id),
          project.name,
          String(project.chats),
          String(project.files),
          String(project.memories),
        ]),
        'No projects yet'
      ),
  }
);

const projectCreation = commands('Create a project', oneProject, {
  about: 'Create a project',
  name: 'project_create',
  show: ({ project }) => `Created project ${project.id}, ${project.name}`,
  takes: { name: 'name' },
});

const projectChange = commands(
  'Change a project',
  oneProject,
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
  }
);

const projectFiles = commands(
  'See the files in a project',
  z.object({ files: z.array(z.object({ id: z.number(), name: z.string() })) }),
  {
    about: 'See the files in a project',
    name: 'project_files',
    show: ({ files }) =>
      table(
        ['File', 'Name'],
        files.map((file) => [String(file.id), file.name]),
        'No files in this project'
      ),
    takes,
  }
);

const fileDeletion = commands('Delete a file from a project', z.undefined(), {
  about: 'Delete a file from a project',
  asks: 'This can’t be undone.',
  name: 'project_delete_file',
  show: () => 'Deleted the file',
  takes: { ...takes, fileId: 'file' },
});

const projectDeletion = commands('Move a project to the Trash', z.undefined(), {
  about: 'Move a project and its chats to the Trash',
  name: 'project_delete',
  show: (_, { id }) => `Moved project ${id} to the Trash`,
  takes,
});

const projects = new Hono()
  .use(requireUser)
  .get('/', projectList, async (c) =>
    c.json({ projects: await listOverviews(c.get('user').id) })
  )
  .post('/', projectCreation, naming, async (c) => {
    const project = await createProject(
      c.get('user').id,
      c.req.valid('json').name
    );

    if (!project) {
      throw new HTTPException(400, { message: projectLimitMessage });
    }

    return c.json({ project }, 201);
  })
  .patch('/:id', projectChange, idParam, change, async (c) => {
    const project = found(
      await updateProject(
        c.get('user').id,
        c.req.valid('param').id,
        c.req.valid('json')
      ),
      'Project not found'
    );

    return c.json({ project });
  })
  .get('/:id/files', projectFiles, idParam, async (c) => {
    const files = found(
      await ownedFiles(c.get('user').id, c.req.valid('param').id),
      'Project not found'
    );

    return c.json({ files });
  })
  .post('/:id/files', idParam, adding, async (c) => {
    const file = found(
      await addFile(
        c.get('user').id,
        c.req.valid('param').id,
        c.req.valid('json')
      ),
      'Project not found'
    );

    return c.json({ file }, 201);
  })
  .delete('/:id/files/:fileId', fileDeletion, fileParam, async (c) => {
    const { fileId, id } = c.req.valid('param');

    found(await removeFile(c.get('user').id, id, fileId), 'File not found');

    return c.body(null, 204);
  })
  .delete('/:id', projectDeletion, idParam, async (c) => {
    found(
      await trashProject(c.get('user').id, c.req.valid('param').id),
      'Project not found'
    );

    return c.body(null, 204);
  });

export default projects;
