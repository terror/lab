import {
  ATTACHMENT_NAME_LENGTH,
  PROJECT_INSTRUCTIONS_LENGTH,
  PROJECT_NAME_LENGTH,
} from '@lab/protocol/lengths';
import { MAX_ATTACHMENT_TEXT } from '@lab/protocol/schemas';
import { Hono } from 'hono';
import { HTTPException } from 'hono/http-exception';
import { z } from 'zod';

import { requireMember } from '../account/members';
import { LEGACY_PATH_WORKSPACE } from '../core/workspaces';
import { found } from '../http/found';
import {
  BODY_BYTES,
  idParam,
  plainText,
  positiveId,
  validator,
} from '../http/validator';
import { addFile, ownedFiles, removeFile } from './files';
import { listOverviews } from './overview';
import {
  createProject,
  oneLine,
  projectLimitMessage,
  trashProject,
  updateProject,
} from './service';

const name = plainText.trim().min(1).max(PROJECT_NAME_LENGTH);

const naming = validator('json', z.object({ name }));

const change = validator(
  'json',
  z
    .object({
      instructions: plainText.max(PROJECT_INSTRUCTIONS_LENGTH).optional(),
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
      .transform((value) => oneLine(value).trim())
      .pipe(z.string().min(1).max(ATTACHMENT_NAME_LENGTH)),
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
  z.object({ fileId: positiveId, id: positiveId })
);

const projects = new Hono()
  .use(requireMember)
  .get('/', async (c) =>
    c.json({ projects: await listOverviews(c.get('user').id) })
  )
  .post('/', naming, async (c) => {
    const ownerId = c.get('user').id;

    const project = await createProject(
      { ownerId, workspaceId: LEGACY_PATH_WORKSPACE },
      c.req.valid('json').name
    );

    if (!project) {
      throw new HTTPException(400, { message: projectLimitMessage });
    }

    return c.json({ project }, 201);
  })
  .patch('/:id', idParam, change, async (c) => {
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
  .get('/:id/files', idParam, async (c) => {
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
  .delete('/:id/files/:fileId', fileParam, async (c) => {
    const { fileId, id } = c.req.valid('param');

    found(await removeFile(c.get('user').id, id, fileId), 'File not found');

    return c.body(null, 204);
  })
  .delete('/:id', idParam, async (c) => {
    found(
      await trashProject(c.get('user').id, c.req.valid('param').id),
      'Project not found'
    );

    return c.body(null, 204);
  });

export default projects;
