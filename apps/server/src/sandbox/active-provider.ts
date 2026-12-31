import { createHmac } from 'node:crypto';
import { rm } from 'node:fs/promises';

import { credentials } from '../core/credentials';
import { policy } from '../core/policy';
import { VERCEL_SANDBOX } from '../core/server-only';
import { FIRST_WORKSPACE } from '../core/workspaces';
import { env } from '../env';
import { openGateway } from './gateway';
import { local } from './local';
import type { SandboxProvider } from './provider';
import { vercel } from './vercel';

export const sandboxProviders = [
  {
    fields: [
      { id: 'apiKey', label: 'Access token', secret: true },
      { id: 'teamId', label: 'Team ID', secret: false },
      { id: 'projectId', label: 'Project ID', secret: false },
    ],
    id: VERCEL_SANDBOX,
    name: 'Vercel Sandbox',
  },
];

async function configuredVercel() {
  const credential = await credentials(FIRST_WORKSPACE).read(VERCEL_SANDBOX);

  const token =
    credential?.type === 'api_key' ? credential.key : env.VERCEL_TOKEN;

  const settings = credential?.type === 'api_key' ? credential.env : undefined;

  const teamId = settings?.teamId ?? env.VERCEL_TEAM_ID;

  const projectId = settings?.projectId ?? env.VERCEL_PROJECT_ID;

  if (!credential && env.LAB_SANDBOX_PROVIDER !== 'vercel') {
    return undefined;
  }

  return token && teamId && projectId
    ? vercel({ projectId, teamId, token })
    : undefined;
}

const gateway = openGateway(
  createHmac('sha256', env.BETTER_AUTH_SECRET).update('computer').digest('hex')
);

const ownComputer =
  env.LAB_SANDBOX_PROVIDER === 'local'
    ? local({ gateway, unix: `${env.LAB_COMPUTER_PATH}/server.sock` })
    : undefined;

export async function startGateway() {
  if (ownComputer) {
    const path = `${env.LAB_COMPUTER_PATH}/gateway.sock`;

    await rm(path, { force: true });

    gateway.listener.listen(path);
  }
}

const override: { provider?: SandboxProvider } = {};

export async function activeProvider() {
  return override.provider ?? ownComputer ?? configuredVercel();
}

export function useSandboxProvider(provider: SandboxProvider | undefined) {
  override.provider = provider;
}

export async function providerFor(workspaceId: number, ownerId: string) {
  if (workspaceId !== FIRST_WORKSPACE) {
    return undefined;
  }

  return (await policy(ownerId)).computer ? activeProvider() : undefined;
}

export async function requireProvider(workspaceId: number, ownerId: string) {
  const provider = await providerFor(workspaceId, ownerId);

  if (!provider) {
    throw new Error("The user's computer isn't set up.");
  }

  return provider;
}
