import type { ConversationId } from '@earendil-works/pi-durable';
import { type NetworkMode, networkOf, userDocs } from '@lab/harness';

import { readUserDoc } from '../core/user-docs';
import { found } from '../http/found';
import { activeProvider, providerFor } from './active-provider';
import type { SandboxComputer } from './provider';

const NO_COMPUTER = 'Lab has no computer yet';

function computerName(ownerId: string) {
  return `lab-${ownerId.toLowerCase().replaceAll(/[^a-z0-9-]/g, '-')}`;
}

export async function networkMode(ownerId: string): Promise<NetworkMode> {
  return networkOf((await readUserDoc(userDocs.computer, ownerId))?.network);
}

export function computerOf(ownerId: string): SandboxComputer {
  return {
    name: computerName(ownerId),
    networkMode: () => networkMode(ownerId),
  };
}

export async function inspectComputer(ownerId: string) {
  const provider = await providerFor(ownerId);

  return provider?.inspect(computerName(ownerId));
}

export async function applyComputerNetwork(ownerId: string) {
  const provider = await providerFor(ownerId);

  await provider?.network(computerOf(ownerId));
}

async function computerProvider(ownerId: string) {
  const provider = await providerFor(ownerId);

  found(
    (await provider?.inspect(computerName(ownerId))) ?? undefined,
    NO_COMPUTER
  );

  return found(provider, NO_COMPUTER);
}

export async function stopComputer(ownerId: string) {
  await (await computerProvider(ownerId)).stop(computerName(ownerId));
}

export async function resetComputer(ownerId: string) {
  await (await computerProvider(ownerId)).destroy(computerName(ownerId));
}

export async function destroyComputer(ownerId: string) {
  await (await activeProvider())?.destroy(computerName(ownerId));
}

export async function removeChatFolder(
  ownerId: string,
  conversationId: ConversationId
) {
  await (
    await activeProvider()
  )?.remove(computerName(ownerId), `chats/${conversationId}`);
}
