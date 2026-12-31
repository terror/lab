import { auth } from '@modelcontextprotocol/sdk/client/auth.js';
import { Hono } from 'hono';
import { z } from 'zod';

import { requireUser } from '../account/auth';
import { requireMember } from '../account/members';
import type { Fetch } from '../core/addresses';
import { report } from '../core/report';
import { LEGACY_PATH_WORKSPACE } from '../core/workspaces';
import { found } from '../http/found';
import { rateLimit } from '../http/limits';
import { idParam, validator } from '../http/validator';
import {
  cancelSignIn,
  connectorFetch,
  finishingAuth,
  signInIssuer,
  signInScope,
  startedSignIn,
  startingAuth,
  stateConnector,
} from './auth';
import { refreshConnector } from './connections';
import {
  addConnector,
  changeConnectorKey,
  chooseTools,
  connectorChange,
  connectorFields,
  connectorKeyField,
  deleteConnector,
  existing,
  listConnectors,
  toolChange,
  updateConnector,
} from './service';
import { connectorService, listServices } from './services';

const creation = validator('json', connectorFields);

const callback = validator(
  'query',
  z.object({
    code: z.string().min(1).optional(),
    error: z.string().optional(),
    iss: z.string().optional(),
    state: z.string().min(1),
  })
);

const change = validator('json', connectorChange);

const key = validator('json', z.object({ apiKey: connectorKeyField }));

const tools = validator('json', toolChange);

const SETTINGS = '/settings?section=connectors';

const SIGN_IN_TIMEOUT = 15_000;

async function signInFetch(
  connector: Parameters<typeof connectorFetch>[0]
): Promise<Fetch> {
  const fetch = await connectorFetch(connector);

  return (url, init) =>
    fetch(url, { ...init, signal: AbortSignal.timeout(SIGN_IN_TIMEOUT) });
}

async function signIn(run: () => Promise<string>) {
  try {
    return await run();
  } catch (error) {
    report(error);

    return `${SETTINGS}&error=failed`;
  }
}

function withoutSlash(issuer: string) {
  return issuer.replace(/\/$/, '');
}

export const connectorCallback = new Hono().get(
  '/callback',
  requireUser,
  callback,
  async (c) => {
    const user = c.get('user');

    const { code, error, iss, state } = c.req.valid('query');

    const id = found(stateConnector(state), 'Connector not found');

    const row = await existing(user.id, id);

    return c.redirect(
      await signIn(async () => {
        const started = await startedSignIn(id, state);

        if (!started) {
          return `${SETTINGS}&error=expired`;
        }

        if (error || !code) {
          await cancelSignIn(id);

          return SETTINGS;
        }

        const issuer = signInIssuer(row, started);

        if (iss && issuer && withoutSlash(iss) !== withoutSlash(issuer)) {
          return `${SETTINGS}&error=unexpected`;
        }

        await auth(finishingAuth(row, started), {
          authorizationCode: code,
          fetchFn: await signInFetch(row),
          serverUrl: row.url,
        });

        await refreshConnector(row);

        return SETTINGS;
      })
    );
  }
);

const connectors = new Hono()
  .use(requireMember)
  .get('/', async (c) => c.json(await listConnectors(c.get('user').id)))
  .get('/services', (c) => c.json({ services: listServices() }))
  .post('/', rateLimit('connectors'), creation, async (c) => {
    const user = c.get('user');

    await addConnector(user, LEGACY_PATH_WORKSPACE, c.req.valid('json'));

    return c.json(await listConnectors(user.id), 201);
  })
  .patch('/:id', idParam, change, async (c) => {
    const user = c.get('user');

    await updateConnector(user, c.req.valid('param').id, c.req.valid('json'));

    return c.json(await listConnectors(user.id));
  })
  .put('/:id/key', rateLimit('connectors'), idParam, key, async (c) => {
    const user = c.get('user');

    await changeConnectorKey(
      user,
      c.req.valid('param').id,
      c.req.valid('json').apiKey
    );

    return c.json(await listConnectors(user.id));
  })
  .put('/:id/tools', idParam, tools, async (c) => {
    const user = c.get('user');

    await chooseTools(user, c.req.valid('param').id, c.req.valid('json'));

    return c.json(await listConnectors(user.id));
  })
  .get('/:id/authorize', idParam, async (c) => {
    const user = c.get('user');

    const row = await existing(user.id, c.req.valid('param').id);

    return c.redirect(
      await signIn(async () => {
        const fetchFn = await signInFetch(row);

        const redirects = new Array<URL>();

        await auth(
          startingAuth(row, (url) => {
            redirects.push(url);
          }),
          {
            fetchFn,
            scope:
              connectorService(row.url)?.scope ??
              (await signInScope(row.url, fetchFn)),
            serverUrl: row.url,
          }
        );

        return redirects[0]?.href ?? SETTINGS;
      })
    );
  })
  .post('/:id/reconnect', rateLimit('connectors'), idParam, async (c) => {
    const user = c.get('user');

    await refreshConnector(await existing(user.id, c.req.valid('param').id));

    return c.json(await listConnectors(user.id));
  })
  .delete('/:id', idParam, async (c) => {
    const user = c.get('user');

    await deleteConnector(user, c.req.valid('param').id);

    return c.json(await listConnectors(user.id));
  });

export default connectors;
