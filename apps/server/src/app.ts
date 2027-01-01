import { BACKGROUND_CONTEXT } from '@earendil-works/chord/context';
import { ping } from '@lab/db';
import { EXTENSION_ANCESTORS, opensInPanel } from '@lab/protocol/extension';
import { Hono } from 'hono';
import { generateSpecs } from 'hono-openapi';
import { compress } from 'hono/compress';
import { HTTPException } from 'hono/http-exception';
import { logger } from 'hono/logger';
import { secureHeaders } from 'hono/secure-headers';
import { fileURLToPath } from 'node:url';

import { askFirst } from './account/agent-sign-in';
import { auth, requireUser } from './account/auth';
import { passwordsOn } from './account/passwords';
import appData, { appEvents } from './app-data/routes';
import { homeScreen, libraryApps, pinnedApps } from './artifacts/list-routes';
import artifacts from './artifacts/routes';
import capabilities from './capabilities/routes';
import changelog from './changelog';
import conversations from './chats/routes';
import { clientMetadata, clientMetadataUrl } from './connectors/auth';
import connectors from './connectors/routes';
import { db } from './core/db';
import { harness } from './core/harness';
import { report } from './core/report';
import dictation from './dictation/routes';
import documents, { chatDocumentRoutes } from './documents/routes';
import { env } from './env';
import uploads from './files/routes';
import frame, { framePaths } from './frame';
import { COMMANDS_VERSION } from './http/commands';
import { docsPage } from './http/docs';
import { offerCommands, offeredCommands } from './http/offered';
import { errorResponse, errorResponses, tagByResource } from './http/openapi';
import { contentSecurityPolicy, docsSecurityPolicy } from './http/security';
import { limitBody } from './http/validator';
import library from './library/routes';
import mcp from './mcp/routes';
import memory from './memory/routes';
import milestones from './milestones';
import { listModels } from './models/models';
import presence from './people/presence';
import profile from './people/profile-routes';
import people from './people/routes';
import preferences from './preferences/routes';
import projects from './projects/routes';
import providers from './providers/routes';
import push from './push/routes';
import computer from './sandbox/routes';
import schedules from './schedules/routes';
import sdk from './sdk/routes';
import search from './search/routes';
import { readPage, site } from './site';
import skills from './skills/routes';
import trash from './trash/routes';
import usage from './usage/routes';
import workspace from './workspace/routes';

const AUTH_BODY_BYTES = 64 * 1024;

const web = fileURLToPath(new URL('../../web/dist', import.meta.url));

const shell = await readPage(web, env.SENTRY_WEB_DSN);

const app = new Hono();

export function logRequest(line: string) {
  console.log(
    line.replace(/\?\S*/, '').replace(/\/[^\s/]*(?:@|%40)[^\s/]*/gi, '/…')
  );
}

if (process.env.NODE_ENV !== 'test') {
  app.use(logger(logRequest));
}
app.use('/api/*', compress());
app.use('/frame/*', compress());
const headers = {
  permissionsPolicy: {
    bluetooth: [],
    camera: [],
    clipboardRead: [],
    clipboardWrite: ['self'],
    displayCapture: [],
    geolocation: ['self'],
    hid: [],
    idleDetection: [],
    microphone: ['self'],
    midi: [],
    payment: [],
    screenWakeLock: ['self'],
    serial: [],
    usb: [],
  },
  referrerPolicy: 'strict-origin-when-cross-origin',
  strictTransportSecurity: 'max-age=31536000; includeSubDomains',
  xFrameOptions: 'DENY',
};

const appHeaders = secureHeaders({
  ...headers,
  contentSecurityPolicy: contentSecurityPolicy(shell, env.SENTRY_WEB_DSN),
});

const panelHeaders = secureHeaders({
  ...headers,
  contentSecurityPolicy: contentSecurityPolicy(
    shell,
    env.SENTRY_WEB_DSN,
    EXTENSION_ANCESTORS
  ),
});

const docsHeaders = secureHeaders({
  ...headers,
  contentSecurityPolicy: docsSecurityPolicy(docsPage),
});

function headersFor(path: string) {
  if (path === '/api/docs') {
    return docsHeaders;
  }

  return opensInPanel(path) ? panelHeaders : appHeaders;
}

app.use(async (c, next) => {
  if (framePaths.has(c.req.path)) {
    await next();
    return;
  }

  const apply = headersFor(c.req.path);

  let own: string | null = null;

  await apply(c, async () => {
    await next();
    own = c.res.headers.get('content-security-policy');
  });

  if (own) {
    c.res.headers.set('content-security-policy', own);
  }
});

const api = new Hono()
  .get('/health', async (c) => {
    await ping(db);

    const { scheduling } = await harness().inspect(BACKGROUND_CONTEXT);

    if (scheduling !== 'running') {
      throw new HTTPException(503, { message: 'Harness is not running' });
    }

    return c.json({ status: 'ok' });
  })
  .on(['GET', 'POST'], '/auth/*', limitBody(AUTH_BODY_BYTES), (c) =>
    auth.handler(askFirst(c.req.raw))
  )
  .route('/', changelog)
  .route('/capabilities', capabilities)
  .get('/models', requireUser, async (c) => c.json(await listModels()))
  .route('/computer', computer)
  .get('/connectors/client-metadata.json', (c) =>
    c.json({ ...clientMetadata, client_id: clientMetadataUrl })
  )
  .route('/connectors', connectors)
  .route('/conversations/:id/app-events', appEvents)
  .route('/conversations/:id/artifacts', appData)
  .route('/conversations/:id/artifacts', artifacts)
  .route('/conversations/:id/documents', chatDocumentRoutes)
  .route('/conversations/home', homeScreen)
  .route('/conversations/pins', pinnedApps)
  .route('/conversations', conversations)
  .route('/dictation', dictation)
  .route('/documents', documents)
  .route('/people', people)
  .route('/preferences', preferences)
  .route('/presence', presence)
  .route('/profile', profile)
  .route('/projects', projects)
  .route('/providers', providers)
  .route('/push', push)
  .route('/library/apps', libraryApps)
  .route('/library', library)
  .route('/mcp', mcp)
  .route('/memory', memory)
  .route('/milestones', milestones)
  .route('/schedules', schedules)
  .route('/search', search)
  .get('/sign-in', (c) => c.json({ passwords: passwordsOn() }))
  .route('/sdk', sdk)
  .route('/skills', skills)
  .route('/trash', trash)
  .route('/uploads', uploads)
  .route('/usage', usage)
  .route('/workspace', workspace);

export type AppType = typeof api;

app.route('/api', api);
app.get('/api/openapi.json', requireUser, async (c) =>
  c.json(
    tagByResource(
      await generateSpecs(app, {
        documentation: {
          info: {
            description: 'The HTTP API behind the Lab web app.',
            title: 'Lab API',
            version: env.RAILWAY_GIT_COMMIT_SHA,
          },
        },
        defaultOptions: { ALL: { responses: errorResponses } },
        defaultValidationErrorResponse: errorResponse('Invalid request'),
        includeEmptyPaths: true,
        exclude: [
          '/api/commands',
          '/api/openapi.json',
          '/api/docs',
          /^\/frame/,
          /^\/api\/auth\//,
        ],
      })
    )
  )
);

app.get('/api/commands', requireUser, async (c) =>
  c.json({
    commands: (await offeredCommands()).commands,
    version: COMMANDS_VERSION,
  })
);

offerCommands(app);

app.get('/api/docs', requireUser, (c) => c.html(docsPage));

app.all('/api/*', (c) => c.notFound());

for (const document of ['authorization-server', 'protected-resource']) {
  app.get(`/.well-known/oauth-${document}/*`, (c) => auth.handler(c.req.raw));
}

app.route('/frame', frame);

app.route('/', site(web, shell));

app.notFound((c) => c.json({ error: 'Not found' }, 404));

app.onError((error, c) => {
  if (error instanceof HTTPException) {
    return c.json({ error: error.message }, error.status);
  }

  report(error);

  return c.json({ error: 'Couldn’t finish that. Try again.' }, 500);
});

export default app;
