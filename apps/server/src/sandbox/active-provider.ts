import { createHmac } from 'node:crypto';
import { rm } from 'node:fs/promises';

import { credentials } from '../core/credentials';
import { policy } from '../core/policy';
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
    id: 'vercel-sandbox',
    name: 'Vercel Sandbox',
  },
];

async function configuredVercel() {
  const credential = await credentials.read('vercel-sandbox');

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

export async function providerFor(ownerId: string) {
  return (await policy(ownerId)).computer ? activeProvider() : undefined;
}

export async function requireProvider(ownerId: string) {
  const { active, computer } = await policy(ownerId);

  // A command that starts as its owner is deleted would make a new computer,
  // which nothing would remove.
  const provider = active && computer ? await activeProvider() : undefined;

  if (!provider) {
    throw new Error("The user's computer isn't set up.");
  }

  return provider;
}
