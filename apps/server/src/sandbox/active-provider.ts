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

function configuredLocal() {
  const token = env.LAB_COMPUTER_TOKEN;

  if (!token) {
    return undefined;
  }

  const gateway = openGateway(token);

  const provider = local({
    address: env.LAB_COMPUTER_ADDRESS,
    gateway,
    gatewayHost: env.LAB_COMPUTER_GATEWAY,
    token,
  });

  return { gateway, provider };
}

const ownComputer = configuredLocal();

export function startGateway() {
  const { port } = new URL(`http://${env.LAB_COMPUTER_GATEWAY}`);

  ownComputer?.gateway.listener.listen(Number(port), '0.0.0.0');
}

const override: { provider?: SandboxProvider } = {};

export async function activeProvider() {
  return override.provider ?? ownComputer?.provider ?? configuredVercel();
}

export function useSandboxProvider(provider: SandboxProvider | undefined) {
  override.provider = provider;
}

export async function providerFor(ownerId: string) {
  return (await policy(ownerId)).computer ? activeProvider() : undefined;
}

export async function requireProvider(ownerId: string) {
  const provider = await providerFor(ownerId);

  if (!provider) {
    throw new Error("The user's computer isn't set up.");
  }

  return provider;
}
