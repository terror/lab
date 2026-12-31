import { fauxAssistantMessage } from '@earendil-works/pi-ai';
import { schema } from '@lab/db';
import { documentTypes } from '@lab/protocol/schemas';
import { expect, onTestFinished, spyOn, test } from 'bun:test';
import { eq } from 'drizzle-orm';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';

import { connect } from '../test/agent';
import { signIn, signInAdmin } from '../test/auth';
import {
  call,
  chat,
  create,
  entries,
  idle,
  raw,
  resetWorkspace,
  settle,
  toolDetails,
  upload,
} from '../test/client';
import { mac, share } from '../test/mac';
import { script, toolCall } from '../test/models';
import { workbook } from '../test/office';
import { person } from '../test/people';
import app, { logRequest } from './app';
import { db } from './core/db';
import { harness } from './core/harness';
import { workspaceRoutes } from './core/rules';
import { FIRST_WORKSPACE } from './core/workspaces';
import { env } from './env';

function file(name: string, type: string) {
  return new File([new Uint8Array(2_000_000)], name, { type });
}

test('health reports ok', async () => {
  expect(await call(new Headers(), 'GET', '/health')).toEqual({
    body: { status: 'ok' },
    status: 200,
  });
});

test('auth requests with oversized bodies are rejected', async () => {
  expect(
    await call(new Headers(), 'POST', '/auth/sign-in/social', {
      callbackURL: '/',
      foo: 'a'.repeat(100_000),
      provider: 'google',
    })
  ).toEqual({
    body: { error: 'Request body is too large' },
    status: 413,
  });
});

test('signed-in requests over 1 MB are refused unless they carry a file or a message', async () => {
  const headers = await signIn();

  const sent = async (
    method: string,
    path: string,
    field: string,
    value: File
  ) => {
    const body = new FormData();

    body.append(field, value);

    return (await app.request(`/api${path}`, { body, headers, method })).status;
  };

  const message = await call(headers, 'POST', '/conversations', {
    content: 'a'.repeat(2_000_000),
  });

  await idle(message.body.id);

  expect({
    message: message.status,
    picture: await sent(
      'PUT',
      '/profile/picture',
      'picture',
      file('foo.png', 'image/png')
    ),
    preferences: await call(headers, 'PATCH', '/preferences', {
      foo: 'a'.repeat(1_000_000),
      theme: 'dark',
    }),
    upload: await sent(
      'POST',
      '/uploads',
      'document',
      file('foo.pdf', 'application/pdf')
    ),
  }).toEqual({
    message: 201,
    picture: 200,
    preferences: {
      body: { error: 'Request body is too large' },
      status: 413,
    },
    upload: 201,
  });
});

test('health fails when the harness is not running', async () => {
  spyOn(harness(), 'inspect').mockResolvedValueOnce({
    scheduling: 'closing',
    submissions: [],
    tasks: [],
  });

  expect(await call(new Headers(), 'GET', '/health')).toEqual({
    body: { error: 'Harness is not running' },
    status: 503,
  });
});

test('request logs leave out query strings', () => {
  const log = spyOn(console, 'log').mockImplementation(() => undefined);

  logRequest('<-- GET /api/search?q=foo');
  logRequest('--> GET /api/search?q=foo 200 1ms');

  expect(log.mock.calls).toEqual([
    ['<-- GET /api/search'],
    ['--> GET /api/search 200 1ms'],
  ]);
});

test('the 0.13.0 lab program still gets its answers', async () => {
  Object.assign(env, { GOOGLE_CLIENT_ID: undefined, LAB_ALLOWED_EMAILS: [] });

  const headers = await signInAdmin();

  const somebody = await person();

  const id = await create(headers);

  const [row] = await db
    .select({ ownerId: schema.conversation.ownerId })
    .from(schema.conversation)
    .where(eq(schema.conversation.id, id));

  const [task] = await db
    .insert(schema.scheduledTask)
    .values({
      cron: '0 9 * * *',
      description: 'foo',
      ownerId: row!.ownerId,
      prompt: 'foo',
      timezone: 'UTC',
      title: 'foo',
      workspaceId: FIRST_WORKSPACE,
    })
    .returning({ id: schema.scheduledTask.id });

  onTestFinished(async () => {
    await db.delete(schema.scheduledTask);
    await resetWorkspace();
  });

  const model = {
    id: 'anthropic/claude-haiku-5.5',
    provider: 'vercel-ai-gateway',
  };

  const message = { attachments: [], content: 'foo' };

  const email = 'foo@bar.test';

  const chatPath = `/conversations/${id}`;

  const personPath = `/people/${somebody.id}`;

  const taskPath = `/schedules/${task!.id}`;

  const answers: Record<string, unknown> = {};

  async function ask(method: string, path: string, body?: unknown) {
    const response = await raw(headers, path, method, body);

    const text = await response.text();

    const type = response.headers.get('content-type') ?? '';

    const parsed = type.startsWith('application/json')
      ? JSON.parse(text)
      : type;

    const keys =
      typeof parsed === 'object'
        ? Object.keys(parsed ?? {}).toSorted()
        : parsed;

    const route = path.replace(/\/(\d+|\w{32})(?=\/|$)/, '/:id');

    answers[`${method} ${route}`] = [response.status, keys];

    return parsed;
  }

  await ask('GET', '/health');
  await ask('GET', '/sign-in');
  await ask('POST', '/auth/handoff/accept', {
    token: 'foo',
    verifier: 'a'.repeat(43),
  });
  await ask('GET', '/auth/get-session');
  await ask('GET', '/models');
  await ask('PUT', '/workspace/default-model', model);
  await ask('GET', '/providers');
  await ask('PUT', '/providers/exa', { apiKey: 'foo', method: 'api_key' });
  await ask('POST', '/providers/local/try', { id: 'foo' });
  await ask('DELETE', '/providers/exa');
  await ask('GET', '/people');
  await ask('POST', '/people/invites', { email });
  await ask('POST', '/people/links', { email });

  const { invites } = (await call(headers, 'GET', '/people')).body;

  const { id: inviteId } = invites.find(
    (invite: { email: string }) => invite.email === email
  );

  await ask('DELETE', `/people/invites/${inviteId}`);
  await ask('PATCH', personPath, { limit: 5 });
  await ask('GET', '/computer');
  await ask('GET', '/computer/cloud');
  await ask('GET', '/schedules');
  await ask('PATCH', taskPath, { enabled: false });
  await ask('POST', `${taskPath}/run`, {});
  await ask('GET', '/usage?days=30');
  await ask('GET', '/search?q=foo');
  await ask('GET', '/conversations?limit=20');
  await ask('POST', '/conversations', message);
  await ask('PUT', `${chatPath}/model`, model);
  await ask('POST', `${chatPath}/messages`, message);
  await ask('GET', `${chatPath}/entries?limit=1&order=descending`);
  await ask('GET', `${chatPath}/answer?after=0`);
  await settle();
  await ask('DELETE', chatPath);
  await ask('POST', '/auth/sign-out', {});

  const empty = [204, ''];

  const everyone = ['invites', 'people', 'removed'];

  expect(answers).toEqual({
    'DELETE /conversations/:id': empty,
    'DELETE /people/invites/:id': [200, everyone],
    'DELETE /providers/exa': empty,
    'GET /auth/get-session': [200, ['session', 'user']],
    'GET /computer': [200, ['mac', 'network', 'provider']],
    'GET /computer/cloud': [200, ['computer']],
    'GET /conversations/:id/answer?after=0': [200, 'text/event-stream'],
    'GET /conversations/:id/entries?limit=1&order=descending': [
      200,
      ['items', 'next'],
    ],
    'GET /conversations?limit=20': [200, ['conversations', 'next']],
    'GET /health': [200, ['status']],
    'GET /models': [200, ['default', 'limited', 'models']],
    'GET /people': [200, everyone],
    'GET /providers': [200, ['providers']],
    'GET /schedules': [200, ['tasks']],
    'GET /search?q=foo': [
      200,
      ['apps', 'chats', 'files', 'projects', 'schedules'],
    ],
    'GET /sign-in': [200, ['passwords']],
    'GET /usage?days=30': [
      200,
      ['conversations', 'daily', 'models', 'summary'],
    ],
    'PATCH /people/:id': [200, everyone],
    'PATCH /schedules/:id': [200, ['task']],
    'POST /auth/handoff/accept': [400, ['message']],
    'POST /auth/sign-out': [200, ['success']],
    'POST /conversations': [201, ['id']],
    'POST /conversations/:id/messages': [202, ['id']],
    'POST /people/invites': [201, everyone],
    'POST /people/links': [200, ['link']],
    'POST /providers/local/try': [404, ['error']],
    'POST /schedules/:id/run': [200, ['task']],
    'PUT /conversations/:id/model': empty,
    'PUT /providers/exa': empty,
    'PUT /workspace/default-model': empty,
  });
});

type Shape = {
  anyOf?: Shape[];
  const?: unknown;
  enum?: unknown[];
  oneOf?: Shape[];
  properties?: Record<string, Shape>;
  required?: string[];
  type?: string;
};

type Operation = {
  parameters?: { in: string; name: string; required?: boolean }[];
  requestBody?: { content: Record<string, { schema: Shape }> };
};

type Spec = { paths: Record<string, Record<string, Operation>> };

type Values = Record<string, number | string>;

type Fixtures = { params: Record<string, Values[]>; references: Values };

type Case = {
  body?: unknown;
  foreign: boolean;
  method: string;
  path: string;
  route: string;
};

const secret = randomUUID();

const open = new Set([
  'GET /api/connectors/client-metadata.json',
  'GET /api/health',
  'GET /api/sign-in',
  'GET /api/mcp/connect',
  'GET /api/version',
]);

const routes = [
  ...new Set(
    app.routes
      .filter(
        ({ method, path }) =>
          method !== 'ALL' &&
          path.startsWith('/api/') &&
          !path.startsWith('/api/auth/')
      )
      .map(({ method, path }) => `${method} ${path.replace(':workspace', '1')}`)
  ),
];

const scalars: Record<string, unknown> = {
  array: [],
  boolean: true,
  integer: 1,
  number: 1,
  string: 'foo',
};

function sample(shape: Shape, references: Values): unknown {
  const [variant] = shape.oneOf ?? shape.anyOf ?? [];

  if (shape.const !== undefined) {
    return shape.const;
  }

  if (shape.enum) {
    return shape.enum[0];
  }

  if (variant) {
    return sample(variant, references);
  }

  if (shape.type !== 'object') {
    return scalars[shape.type ?? ''];
  }

  const properties = Object.entries(shape.properties ?? {});

  const required = new Set(shape.required ?? properties.map(([name]) => name));

  return Object.fromEntries(
    properties.flatMap(([name, property]) => {
      if (name in references) {
        return [[name, references[name]]];
      }

      return required.has(name) ? [[name, sample(property, references)]] : [];
    })
  );
}

function referenced(body: unknown, references: Values) {
  return typeof body === 'object' && body !== null
    ? Object.keys(references).filter((name) => name in body)
    : [];
}

function expand(
  spec: Spec,
  route: string,
  owner: Fixtures,
  intruder: Fixtures
) {
  const [method = '', path = ''] = route.split(' ');

  const address = path.replace(/^\/api(\/w\/1)?/, '');

  const described = address.replace(/:(\w+)/g, '{$1}');

  const { [method.toLowerCase()]: operation } =
    spec.paths[`/api${described}`] ??
    spec.paths[`/api/w/{workspace}${described}`] ??
    {};

  const names = [...path.matchAll(/:(\w+)/g)].map(([, name = '']) => name);

  const queries = (operation?.parameters ?? []).flatMap(
    ({ in: location, name, required }) =>
      location === 'query' && required ? [name] : []
  );

  const shape = operation?.requestBody?.content['application/json']?.schema;

  const resource = address.split('/')[1] ?? '';

  const sets = owner.params[resource] ?? [{}];

  if (names.some((name) => sets.some((values) => !(name in values)))) {
    return { cases: [], missing: [route] };
  }

  const request = (values: Values, references: Values) => {
    const filled = path.replace(/:(\w+)/g, (_, name: string) =>
      String(values[name])
    );

    const query = new URLSearchParams(
      Object.fromEntries(
        queries.map((name) => [name, String(values[name] ?? secret)])
      )
    );

    return {
      body: shape && sample(shape, references),
      method,
      path: query.size > 0 ? `${filled}?${query.toString()}` : filled,
      route: `${method} ${address}`,
    };
  };

  const direct = (names.length > 0 ? sets : sets.slice(0, 1)).map((values) => {
    const made = request(values, owner.references);

    return {
      ...made,
      foreign:
        names.length > 0 ||
        queries.some((name) => name in values) ||
        referenced(made.body, owner.references).length > 0,
    };
  });

  const own = intruder.params[resource]?.[0];

  const crossed =
    names.length > 0 && own
      ? referenced(direct[0]?.body, owner.references).map((name) => ({
          ...request(own, {
            ...intruder.references,
            [name]: owner.references[name] ?? '',
          }),
          foreign: true,
        }))
      : [];

  return { cases: [...direct, ...crossed], missing: [] };
}

async function send(headers: Headers, { body, method, path }: Case) {
  const response = await raw(headers, path.slice('/api'.length), method, body);

  if (response.headers.get('content-type')?.startsWith('text/event-stream')) {
    await response.body?.cancel();

    return { status: response.status, streams: true, text: '' };
  }

  return {
    status: response.status,
    streams: false,
    text: await response.text(),
  };
}

function defined<T>(value: T | undefined) {
  if (value === undefined) {
    throw new Error('Missing fixture');
  }

  return value;
}

function named<T extends { name?: string; text?: string }>(items: T[]) {
  return defined(items.find(({ name, text }) => (name ?? text) === secret));
}

async function seed(headers: Headers): Promise<Fixtures> {
  const { body: uploaded } = await upload(
    headers,
    new File([workbook, secret], 'foo.xlsx', { type: documentTypes.xlsx }),
    new File(['bar'], 'bar.png', { type: 'image/png' })
  );

  script(
    toolCall('artifact_create', {
      content: '<p>foo</p>',
      id: 'bar',
      title: secret,
    }),
    toolCall('delegate', { tasks: [{ prompt: secret, title: secret }] }),
    fauxAssistantMessage(secret),
    fauxAssistantMessage('baz')
  );

  const id = await chat(headers, {
    attachments: [
      { data: 'Zm9v', mimeType: 'image/png', name: secret, type: 'image' },
      { name: secret, text: secret, type: 'file', uploadId: uploaded.id },
    ],
    content: secret,
    model: { id: 'anthropic/claude-haiku-5.5', provider: 'vercel-ai-gateway' },
  });

  const conversation = `/conversations/${id}`;

  const edit = new FormData();

  edit.set('content', new File([workbook, secret], 'foo'));
  edit.set('session', randomUUID());
  edit.set('uploadId', uploaded.id);

  const edited = await app.request(`/api${conversation}/documents`, {
    body: edit,
    headers,
    method: 'POST',
  });

  const { id: document } = z
    .object({ id: z.string() })
    .parse(await edited.json());

  const delegated = (await toolDetails(headers, id)).find(
    (details) => (details as { subagents?: unknown })?.subagents
  ) as { subagents: { id: number }[] };

  const agentId = defined(delegated.subagents[0]).id;

  const { body: submission } = await call(
    headers,
    'POST',
    `${conversation}/messages`,
    { content: secret }
  );

  await settle(id);

  const { id: entryId } = defined(
    (await entries(headers, id)).find(
      ({ model }) => model?.[0]?.role === 'user'
    )
  );

  await call(headers, 'PATCH', conversation, { pinned: true, title: secret });

  await call(headers, 'PUT', `${conversation}/artifacts/bar/pin`, {
    projectId: null,
  });

  await call(headers, 'PUT', `${conversation}/artifacts/bar/state?key=foo`, {
    value: JSON.stringify(secret),
  });

  const [project, trashedProject] = (await Promise.all(
    [0, 1].map(async () => {
      const { body } = await call(headers, 'POST', '/projects', {
        name: secret,
      });

      return body.project.id;
    })
  )) as [number, number];

  await call(headers, 'DELETE', `/projects/${trashedProject}`);

  const projectFile = await call(
    headers,
    'POST',
    `/projects/${project}/files`,
    {
      name: secret,
      text: secret,
    }
  );

  const trashedChat = await chat(headers, { content: secret });

  await call(headers, 'PATCH', `/conversations/${trashedChat}`, {
    title: secret,
  });

  await call(headers, 'DELETE', `/conversations/${trashedChat}`);

  const [memory, skills, library] = await Promise.all([
    call(headers, 'POST', '/memory', { text: secret }),
    call(headers, 'POST', '/skills', {
      description: secret,
      instructions: secret,
      name: secret,
    }),
    call(headers, 'GET', '/library'),
  ]);

  const { id: image } = named<{ id: number; kind: string; name: string }>(
    library.body.items.filter(({ kind }: { kind: string }) => kind === 'image')
  );

  script(
    toolCall('artifact_update', { content: `lab-image:${image}`, id: 'bar' }),
    fauxAssistantMessage('baz')
  );

  await call(headers, 'POST', `${conversation}/messages`, { content: secret });

  await settle(id);

  await connect(headers, secret);

  const agents = await call(headers, 'GET', '/mcp/agents');

  const [chatRow] = await db
    .select({ ownerId: schema.conversation.ownerId })
    .from(schema.conversation)
    .where(eq(schema.conversation.id, id));

  const { ownerId } = defined(chatRow);

  const [{ id: connector }] = (await db
    .insert(schema.connector)
    .values({
      name: secret,
      ownerId,
      url: 'http://127.0.0.1:9/mcp',
      workspaceId: FIRST_WORKSPACE,
    })
    .returning({ id: schema.connector.id })) as [{ id: number }];

  await db.insert(schema.appSource).values({
    artifactId: 'bar',
    conversationId: id,
    minutes: 60,
    name: 'foo',
    ownerId,
    readAt: new Date(),
    triedAt: new Date(),
    url: 'https://foo.test',
    value: JSON.stringify(secret),
  });

  const [{ id: schedule }] = (await db
    .insert(schema.scheduledTask)
    .values({
      conversationId: id,
      cron: '0 9 * * *',
      description: secret,
      ownerId,
      prompt: secret,
      timezone: 'UTC',
      title: secret,
      workspaceId: FIRST_WORKSPACE,
    })
    .returning({ id: schema.scheduledTask.id })) as [{ id: number }];

  return {
    params: {
      computer: [{ id: randomUUID() }],
      connectors: [{ id: connector, state: `${connector}.foo` }],
      conversations: [
        {
          agentId,
          artifactId: 'bar',
          entryId,
          id,
          image,
          index: 0,
          key: 'foo',
          name: 'foo',
          submissionId: submission.id,
          uploadId: uploaded.id,
          version: 1,
        },
      ],
      documents: [{ id: document }],
      library: [
        {
          id: named<{ id: number; name: string; upload: unknown }>(
            library.body.items.filter(
              (item: { upload: unknown }) => item.upload
            )
          ).id,
        },
      ],
      mcp: [{ id: defined(agents.body.agents[0] as { id: string }).id }],
      memory: [
        { id: named<{ id: string; text: string }>(memory.body.memories).id },
      ],
      people: [{ id: 1 }],
      projects: [{ fileId: projectFile.body.file.id, id: project }],
      providers: [{ id: 'exa' }],
      schedules: [{ id: schedule }],
      skills: [
        { id: named<{ id: string; name: string }>(skills.body.skills).id },
      ],
      trash: [
        { id: trashedChat, kind: 'conversation' },
        { id: trashedProject, kind: 'project' },
      ],
      uploads: [{ id: uploaded.id, page: 1 }],
    },
    references: { entryId, projectId: project },
  };
}

async function sweep(
  headers: Headers | (() => Promise<Headers>),
  cases: Case[]
) {
  const results = [];

  for (const made of cases) {
    const answer = await send(
      typeof headers === 'function' ? await headers() : headers,
      made
    );

    results.push({ ...made, ...answer });
  }

  return results;
}

type Result = Case & { status: number; streams: boolean; text: string };

function failures(results: Result[], failed: (result: Result) => boolean) {
  return results.flatMap((result) =>
    failed(result) ? [`${result.method} ${result.path} ${result.status}`] : []
  );
}

test('no route reaches another user’s records', async () => {
  const ownerHeaders = await signIn();

  const owner = await seed(ownerHeaders);

  const intruderHeaders = await signIn();

  const intruder = await seed(intruderHeaders);

  const { body: spec } = await call(ownerHeaders, 'GET', '/openapi.json');

  const expanded = routes.map((route) => expand(spec, route, owner, intruder));

  const cases = expanded.flatMap(({ cases: made }) => made);

  const foreign = cases.filter((made) => made.foreign);

  const reads = cases.filter(
    (made) =>
      !made.foreign &&
      made.method === 'GET' &&
      !made.path.endsWith('/conversations/people')
  );

  const snapshot = async () =>
    (await sweep(ownerHeaders, reads)).map(({ path, status, text }) => [
      path,
      status,
      text.replace(/"exportedAt":"[^"]*"|"wait":\d+/, ''),
    ]);

  const before = await snapshot();

  const crossing = await sweep(intruderHeaders, foreign);

  const fresh = await sweep(
    () => signIn(),
    cases.filter((made) => !made.foreign)
  );

  const after = await snapshot();

  const anonymous = await sweep(new Headers(), cases);

  const controls = await sweep(
    ownerHeaders,
    foreign.filter(({ method }) => method === 'GET')
  );

  await share(ownerHeaders);

  const linked = await sweep(ownerHeaders, [
    {
      foreign: false,
      method: 'GET',
      path: `/api/computer/mac/requests?device=${mac.id}&prompts=true`,
      route: 'GET /computer/mac/requests',
    },
  ]);

  const streaming = [...controls, ...linked].filter(({ streams }) => streams);

  expect({
    after,
    anonymous: failures(
      anonymous,
      ({ method, path, status }) =>
        status !== 401 && !open.has(`${method} ${path}`)
    ),
    controls: failures(controls, ({ status }) =>
      [401, 403, 404].includes(status)
    ),
    foreign: failures(
      crossing,
      ({ status }) => status !== 403 && status !== 404
    ),
    leaks: failures([...crossing, ...fresh], ({ text }) =>
      text.includes(secret)
    ),
    missing: expanded.flatMap(({ missing }) => missing),
    seen: JSON.stringify(before).includes(secret),
    streams: [...new Set(streaming.map(({ route }) => route))].toSorted(),
  }).toEqual({
    after: before,
    anonymous: [],
    controls: [],
    foreign: [],
    leaks: [],
    missing: [],
    seen: true,
    streams: Object.keys(workspaceRoutes)
      .filter((route) => workspaceRoutes[route]?.guards.includes('stream'))
      .toSorted(),
  });
}, 30_000);
