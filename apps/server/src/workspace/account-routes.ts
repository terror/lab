import { Hono } from 'hono';
import { z } from 'zod';

import { requireUser } from '../account/auth';
import { found } from '../http/found';
import { positiveId, validator } from '../http/validator';
import { findWorkspace, listWorkspaces } from './service';

const kinds = ['chat', 'project', 'task'] as const;

type Query = Partial<Record<(typeof kinds)[number], number>>;

function named(query: Query) {
  return kinds.flatMap((kind) => {
    const id = query[kind];

    return id === undefined ? [] : [{ id, kind }];
  });
}

const item = validator(
  'query',
  z
    .object({
      chat: positiveId.optional(),
      project: positiveId.optional(),
      task: positiveId.optional(),
    })
    .refine(
      (query) => named(query).length === 1,
      'Name one chat, project or task'
    )
);

export const find = new Hono().get('/', requireUser, item, async (c) => {
  const [wanted] = named(c.req.valid('query'));

  const workspace = found(
    wanted && (await findWorkspace(c.get('user'), wanted.kind, wanted.id)),
    'Not found'
  );

  return c.json({ workspace });
});

export const workspaces = new Hono().get('/', requireUser, async (c) =>
  c.json({ workspaces: await listWorkspaces(c.get('user')) })
);
