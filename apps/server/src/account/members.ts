import type { Context } from 'hono';
import { defineMiddleware } from 'hono/handler';
import { HTTPException } from 'hono/http-exception';
import { matchedRoutes } from 'hono/route';

import { workspaceRoutes } from '../core/rules';
import type { Seat } from '../core/standing';
import { FIRST_WORKSPACE, LEGACY_PATH_WORKSPACE } from '../core/workspaces';
import { seat } from './access';
import { type User, refused, signedIn } from './auth';

export const WORKSPACE_PATH = '/api/w/:workspace';

const WORKSPACE_ID = /^[1-9]\d{0,8}$/;

type Asked = { named: boolean; workspaceId: number };

type Asking = { Variables: { asked?: Asked } };

function missing() {
  return new HTTPException(404, { message: 'Not found' });
}

function ask(c: Context<Asking>, asked: Asked) {
  if (c.get('asked')) {
    throw new Error('This request was already for a workspace');
  }

  c.set('asked', asked);
}

export const namedWorkspace = defineMiddleware<Asking>(async (c, next) => {
  const id = c.req.param('workspace') ?? '';

  if (!WORKSPACE_ID.test(id)) {
    throw missing();
  }

  ask(c, { named: true, workspaceId: Number(id) });

  await next();
});

export const oldAddress = defineMiddleware<Asking>(async (c, next) => {
  ask(c, { named: false, workspaceId: LEGACY_PATH_WORKSPACE });

  await next();
});

async function seatIn(user: User, { named, workspaceId }: Asked) {
  const { access, role = 'member' } = await seat(user, workspaceId);

  if (access === 'uninvited' && named) {
    throw missing();
  }

  if (access !== 'active') {
    throw refused(access);
  }

  return { role, userId: user.id, workspaceId };
}

function converted(c: Context) {
  const routes = matchedRoutes(c).filter(
    ({ method, path }) =>
      method !== 'ALL' && path.startsWith(`${WORKSPACE_PATH}/`)
  );

  return (
    routes.length > 0 &&
    routes.every(
      ({ method, path }) =>
        workspaceRoutes[`${method} ${path.slice(WORKSPACE_PATH.length)}`]
          ?.converted
    )
  );
}

export const requireMember = defineMiddleware<{
  Variables: { asked?: Asked; seat: Seat; user: User };
}>(async (c, next) => {
  const asked = c.get('asked');

  if (!asked) {
    throw new Error('This request has no workspace');
  }

  const { user } = await signedIn(c.req.raw);

  c.set('user', user);
  c.set('seat', await seatIn(user, asked));

  if (asked.workspaceId !== FIRST_WORKSPACE && !converted(c)) {
    throw missing();
  }

  await next();
});
