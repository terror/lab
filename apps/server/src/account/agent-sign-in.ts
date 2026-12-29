import { mcp } from '@better-auth/mcp';
import { createHash } from 'node:crypto';

import { env } from '../env';

const { origin } = new URL(env.LAB_ORIGIN);

const SCOPE = 'offline_access';

export const resource = `${origin}/api/mcp`;

export const challenge = `Bearer resource_metadata="${origin}/.well-known/oauth-protected-resource/api/mcp", scope="${SCOPE}"`;

const loopback = new Set(['127.0.0.1', '[::1]', 'localhost']);

const handsBack = new Set([
  'cursor://anysphere.cursor-mcp/oauth/callback',
  'https://www.cursor.com/agents/mcp/oauth/callback',
]);

function reachesAgent(uri: string) {
  if (handsBack.has(uri)) {
    return true;
  }

  const { hostname, protocol } = new URL(uri);

  return protocol === 'http:' && loopback.has(hostname);
}

export function digest(token: string) {
  return createHash('sha256').update(token).digest('hex');
}

export function bearerToken(headers: Headers) {
  return /^Bearer (\S+)$/i.exec(headers.get('authorization') ?? '')?.[1];
}

export function askFirst(request: Request) {
  const url = new URL(request.url);

  if (!url.pathname.endsWith('/oauth2/authorize')) {
    return request;
  }

  url.searchParams.set('prompt', 'consent');

  return new Request(url.href, { headers: request.headers });
}

export function agentSignIn() {
  return mcp({
    allowDynamicClientRegistration: true,
    allowUnauthenticatedClientRegistration: true,
    clientPrivileges: () => false,
    clientRegistrationDefaultApplicationType: 'infer',
    consentPage: '/api/mcp/connect',
    disableJwtPlugin: true,
    loginPage: '/api/mcp/connect',
    resource,
    scopes: [SCOPE],
    storeTokens: { hash: async (token) => digest(token) },
    validateRedirectUri: (uri, _, registered) =>
      registered && reachesAgent(uri),
  });
}
