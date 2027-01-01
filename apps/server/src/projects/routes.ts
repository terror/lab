import { ATTACHMENT_NAME_LENGTH } from '@lab/protocol/lengths';
import { MAX_ATTACHMENT_TEXT } from '@lab/protocol/schemas';
import { Hono } from 'hono';
import { z } from 'zod';

import { requireUser } from '../account/auth';
import { byPerson } from '../actions/action';
import { routed } from '../actions/route';
import { commands } from '../http/command';
import { found } from '../http/found';
import { table } from '../http/table';
import {
  BODY_BYTES,
  plainText,
  positiveId,
  validator,
} from '../http/validator';
import {
  projectCreate,
  projectDelete,
  projectFileDelete,
  projectNumber,
  projectUpdate,
  takes,
} from './actions';
import { addFile, ownedFiles } from './files';
import { listOverviews } from './overview';
import { oneLine } from './service';

const idParam = validator('param', z.object({ id: projectNumber }));

const BYTES_PER_CHAR = 6;

const adding = validator(
  'json',
  z.object({
    name: plainText
      .transform((value) => oneLine(value).trim())
      .pipe(z.string().min(1).max(ATTACHMENT_NAME_LENGTH))
      .describe('What the file is called'),
    text: z
      .string()
      .min(1)
      .max(MAX_ATTACHMENT_TEXT)
      .refine((value) => !value.includes('\0'), 'Files must be text')
      .describe('What is in the file'),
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
    id: projectNumber,
  })
);

const projectList = commands(
  'See your projects',
  z.object({
    projects: z.array(
      z.object({
        chats: z.number(),
        files: z.number(),
        id: z.number(),
        instructions: z.string(),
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

const projectFiles = commands(
  'See the files in a project',
  z.object({
    files: z.array(
      z.object({
        id: z.number(),
        name: z.string(),
        size: z.number(),
        uploadId: z.string().nullable(),
      })
    ),
  }),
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

const fileAdding = commands('Add a file to a project', z.unknown(), {
  about: 'Add a file with some text to a project',
  name: 'project_add_file',
  show: () => 'Added the file',
  takes: { ...takes, name: 'name', text: 'text' },
});

const fileDeletion = commands('Delete a file from a project', z.undefined(), {
  about: 'Delete a file from a project',
  asks: 'This can’t be undone.',
  name: 'project_delete_file',
  show: () => 'Deleted the file',
  takes: { ...takes, fileId: 'file' },
});

const projects = new Hono()
  .use(requireUser)
  .get('/', projectList, async (c) =>
    c.json({ projects: await listOverviews(c.get('user').id) })
  )
  .get('/:id/files', projectFiles, idParam, async (c) => {
    const files = found(
      await ownedFiles(c.get('user').id, c.req.valid('param').id),
      'Project not found'
    );

    return c.json({ files });
  })
  .post('/:id/files', fileAdding, idParam, adding, async (c) => {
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

    await projectFileDelete.run(byPerson(c.get('user').id), {
      id: fileId,
      project_id: id,
    });

    return c.body(null, 204);
  })
  .route('/', routed(projectCreate))
  .route('/', routed(projectDelete))
  .route('/', routed(projectUpdate));

export default projects;
