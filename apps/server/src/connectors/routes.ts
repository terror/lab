import { assertNever } from '@lab/protocol/assert';
import { TOOL_CHOICES, type ToolChoice } from '@lab/protocol/connectors';
import { auth } from '@modelcontextprotocol/sdk/client/auth.js';
import { Hono } from 'hono';
import { z } from 'zod';

import { requireUser } from '../account/auth';
import type { Fetch } from '../core/addresses';
import { report } from '../core/report';
import { commands } from '../http/command';
import { found } from '../http/found';
import { rateLimit } from '../http/limits';
import { table } from '../http/table';
import { positiveId, validator } from '../http/validator';
import {
  SIGN_IN_PLACES,
  type SignInPlace,
  cancelSignIn,
  connectorFetch,
  finishingAuth,
  signInIssuer,
  signInPlace,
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
  listTools,
  toolChange,
  updateConnector,
} from './service';
import { connectorService, listServices } from './services';

const idParam = validator(
  'param',
  z.object({
    id: positiveId.describe('Number of the connector, from `lab connectors`'),
  })
);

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

const place = validator(
  'query',
  z.object({ from: z.enum(SIGN_IN_PLACES).catch('settings') })
);

const key = validator('json', z.object({ apiKey: connectorKeyField }));

const tools = validator('json', toolChange);

const oneTool = validator(
  'json',
  z.object({
    choice: z.enum(TOOL_CHOICES),
    tool: z
      .string()
      .min(1)
      .max(200)
      .describe('Name of the tool, from `lab connectors tools`'),
  })
);

const addresses: Record<SignInPlace, string> = {
  settings: '/settings?section=connectors',
  welcome: '/welcome?step=connect',
};

const SIGN_IN_TIMEOUT = 15_000;

async function signInFetch(
  connector: Parameters<typeof connectorFetch>[0]
): Promise<Fetch> {
  const fetch = await connectorFetch(connector);

  return (url, init) =>
    fetch(url, { ...init, signal: AbortSignal.timeout(SIGN_IN_TIMEOUT) });
}

async function signIn(address: string, run: () => Promise<string>) {
  try {
    return await run();
  } catch (error) {
    report(error);

    return `${address}&error=failed`;
  }
}

function withoutSlash(issuer: string) {
  return issuer.replace(/\/$/, '');
}

const listed = z.object({
  connectors: z.array(
    z.object({
      enabled: z.boolean(),
      hasKey: z.boolean(),
      id: z.number(),
      name: z.string(),
      state: z.discriminatedUnion('kind', [
        z.object({
          kind: z.literal('connected'),
          tools: z.array(
            z.object({
              choice: z.enum(TOOL_CHOICES),
              description: z.string(),
              name: z.string(),
              readOnly: z.boolean(),
            })
          ),
        }),
        z.object({ kind: z.literal('error'), message: z.string() }),
        z.object({ kind: z.enum(['connecting', 'off', 'unauthorized']) }),
      ]),
      trustReadOnly: z.boolean(),
      url: z.string(),
    })
  ),
});

type Listed = z.infer<typeof listed>['connectors'][number];

function stateOf({ hasKey, state }: Listed) {
  switch (state.kind) {
    case 'connected': {
      const count = state.tools.length;

      return `Connected, ${count} ${count === 1 ? 'tool' : 'tools'}`;
    }
    case 'connecting':
      return 'Connecting';
    case 'off':
      return 'Off';
    case 'unauthorized':
      return hasKey
        ? 'This API key doesn’t work. Change it in Settings'
        : 'Sign in to it in Settings';
    case 'error':
      return state.message;
    default:
      return assertNever(state);
  }
}

function shown({ connectors: rows }: z.infer<typeof listed>) {
  return table(
    ['Connector', 'Name', 'State'],
    rows.map((row) => [String(row.id), row.name, stateOf(row)]),
    'No connectors yet'
  );
}

const takes = { id: 'connector' };

const connectorList = commands('See your connectors', listed, {
  about: 'See the services Lab is connected to',
  name: 'connector_list',
  show: shown,
});

const serviceList = commands(
  'See services you can connect',
  z.object({
    services: z.array(
      z.object({ about: z.string(), name: z.string(), url: z.string() })
    ),
  }),
  {
    about: 'See services Lab knows how to connect to',
    name: 'connector_services',
    show: ({ services }) =>
      table(
        ['Name', 'Address', 'What it does'],
        services.map(({ about, name, url }) => [name, url, about]),
        'No services yet'
      ),
  }
);

const toolChoices: Record<ToolChoice, string> = {
  allow: 'Lab uses it without asking',
  ask: 'Lab asks first',
  off: 'Off',
};

const toolList = commands(
  'See what a connector can do',
  z.object({
    tools: z.array(
      z.object({ choice: z.enum(TOOL_CHOICES), name: z.string() })
    ),
  }),
  {
    about: 'See what Lab can do with a connector',
    name: 'connector_tools',
    show: ({ tools: rows }) =>
      table(
        ['Tool', 'Use'],
        rows.map(({ choice, name }) => [name, toolChoices[choice]]),
        'This connector has no tools'
      ),
    takes,
  }
);

const toolTakes = { ...takes, tool: 'tool' };

const toolChoosing = commands(
  'Choose when Lab uses a tool',
  z.undefined(),
  {
    about: 'Let Lab use a tool without asking you',
    name: 'connector_allow',
    set: { choice: 'allow' },
    show: () => toolChoices.allow,
    takes: toolTakes,
  },
  {
    about: 'Have Lab ask you before it uses a tool',
    name: 'connector_ask',
    set: { choice: 'ask' },
    show: () => toolChoices.ask,
    takes: toolTakes,
  },
  {
    about: 'Stop Lab from using a tool',
    name: 'connector_block',
    set: { choice: 'off' },
    show: () => 'Lab can’t use it any more',
    takes: toolTakes,
  }
);

const connectorCreation = commands('Add a connector', listed, {
  about: 'Connect Lab to a service',
  name: 'connector_add',
  show: shown,
  takes: { name: 'name', url: 'url' },
});

const connectorChanging = commands(
  'Change a connector',
  listed,
  {
    about: 'Rename a connector',
    name: 'connector_rename',
    show: shown,
    takes: { ...takes, name: 'name' },
  },
  {
    about: 'Stop using a connector for now',
    name: 'connector_turn_off',
    set: { enabled: false },
    show: shown,
    takes,
  },
  {
    about: 'Use a connector again',
    name: 'connector_turn_on',
    set: { enabled: true },
    show: shown,
    takes,
  }
);

const connectorRetry = commands('Connect again', listed, {
  about: 'Try to connect to a service again',
  name: 'connector_reconnect',
  show: shown,
  takes,
});

const connectorDeletion = commands('Delete a connector', listed, {
  about: 'Disconnect Lab from a service',
  asks: 'Lab will disconnect from it and forget its sign-in or API key. This can’t be undone.',
  name: 'connector_delete',
  show: shown,
  takes,
});

const connectors = new Hono()
  .use(requireUser)
  .get('/', connectorList, async (c) =>
    c.json(await listConnectors(c.get('user').id))
  )
  .get('/services', serviceList, (c) => c.json({ services: listServices() }))
  .post(
    '/',
    connectorCreation,
    rateLimit('connectors'),
    creation,
    async (c) => {
      const user = c.get('user');

      await addConnector(user.id, c.req.valid('json'));

      return c.json(await listConnectors(user.id), 201);
    }
  )
  .patch('/:id', connectorChanging, idParam, change, async (c) => {
    const user = c.get('user');

    await updateConnector(
      user.id,
      c.req.valid('param').id,
      c.req.valid('json')
    );

    return c.json(await listConnectors(user.id));
  })
  .put('/:id/key', rateLimit('connectors'), idParam, key, async (c) => {
    const user = c.get('user');

    await changeConnectorKey(
      user.id,
      c.req.valid('param').id,
      c.req.valid('json').apiKey
    );

    return c.json(await listConnectors(user.id));
  })
  .get('/:id/tools', toolList, idParam, async (c) =>
    c.json({
      tools: await listTools(c.get('user').id, c.req.valid('param').id),
    })
  )
  .patch('/:id/tools', toolChoosing, idParam, oneTool, async (c) => {
    const { choice, tool } = c.req.valid('json');

    await chooseTools(c.get('user').id, c.req.valid('param').id, {
      choices: { [tool]: choice },
    });

    return c.body(null, 204);
  })
  .put('/:id/tools', idParam, tools, async (c) => {
    const user = c.get('user');

    await chooseTools(user.id, c.req.valid('param').id, c.req.valid('json'));

    return c.json(await listConnectors(user.id));
  })
  .get('/:id/authorize', idParam, place, async (c) => {
    const user = c.get('user');

    const { from } = c.req.valid('query');

    const address = addresses[from];

    const row = await existing(user.id, c.req.valid('param').id);

    return c.redirect(
      await signIn(address, async () => {
        const fetchFn = await signInFetch(row);

        const redirects = new Array<URL>();

        await auth(
          startingAuth(
            row,
            (url) => {
              redirects.push(url);
            },
            from
          ),
          {
            fetchFn,
            scope:
              connectorService(row.url)?.scope ??
              (await signInScope(row.url, fetchFn)),
            serverUrl: row.url,
          }
        );

        return redirects[0]?.href ?? address;
      })
    );
  })
  .get('/callback', callback, async (c) => {
    const user = c.get('user');

    const { code, error, iss, state } = c.req.valid('query');

    const id = found(stateConnector(state), 'Connector not found');

    const row = await existing(user.id, id);

    const from = await signInPlace(id).catch(() => 'settings' as const);

    const address = addresses[from];

    return c.redirect(
      await signIn(address, async () => {
        const started = await startedSignIn(id, state);

        if (!started) {
          return `${address}&error=expired`;
        }

        if (error || !code) {
          await cancelSignIn(id);

          return from === 'welcome' ? `${address}&error=failed` : address;
        }

        const issuer = signInIssuer(row, started);

        if (iss && issuer && withoutSlash(iss) !== withoutSlash(issuer)) {
          return `${address}&error=unexpected`;
        }

        await auth(finishingAuth(row, started), {
          authorizationCode: code,
          fetchFn: await signInFetch(row),
          serverUrl: row.url,
        });

        await refreshConnector(row);

        return address;
      })
    );
  })
  .post(
    '/:id/reconnect',
    connectorRetry,
    rateLimit('connectors'),
    idParam,
    async (c) => {
      const user = c.get('user');

      await refreshConnector(await existing(user.id, c.req.valid('param').id));

      return c.json(await listConnectors(user.id));
    }
  )
  .delete('/:id', connectorDeletion, idParam, async (c) => {
    const user = c.get('user');

    await deleteConnector(user.id, c.req.valid('param').id);

    return c.json(await listConnectors(user.id));
  });

export default connectors;
