import { LOCAL } from '@lab/protocol/local';

import { FIRST_WORKSPACE } from './workspaces';

export const EXA_FREE = 'exa-free';

export const SEARXNG = 'searxng';

export const SPEECH = 'speech';

export const VERCEL_SANDBOX = 'vercel-sandbox';

const serverOnly = new Set([EXA_FREE, LOCAL, SEARXNG, SPEECH, VERCEL_SANDBOX]);

export function mayConnect(workspaceId: number, providerId: string) {
  return workspaceId === FIRST_WORKSPACE || !serverOnly.has(providerId);
}
