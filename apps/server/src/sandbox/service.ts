import { BACKGROUND_CONTEXT } from '@earendil-works/chord/context';
import type { ConversationId } from '@earendil-works/pi-durable';
import { type NetworkMode, defaultNetwork, userDocs } from '@lab/harness';

import { harness } from '../core/harness';
import {
  activeProvider,
  providerFor,
  requireProvider,
} from './active-provider';
import type { SandboxComputer } from './provider';

function computerName(ownerId: string) {
  return `lab-${ownerId.toLowerCase().replaceAll(/[^a-z0-9-]/g, '-')}`;
}

export async function networkMode(ownerId: string): Promise<NetworkMode> {
  return (
    (await harness().snapshot(userDocs.computer, ownerId, BACKGROUND_CONTEXT))
      ?.network ?? defaultNetwork
  );
}

export function computerOf(ownerId: string): SandboxComputer {
  return {
    name: computerName(ownerId),
    networkMode: () => networkMode(ownerId),
  };
}

export async function inspectComputer(ownerId: string) {
  const provider = await providerFor(ownerId);

  return {
    computer: provider
      ? ((await provider.inspect(computerName(ownerId))) ?? null)
      : null,
    provider: provider?.label ?? null,
  };
}

export async function applyComputerNetwork(ownerId: string) {
  const provider = await providerFor(ownerId);

  await provider?.network(computerOf(ownerId));
}

export async function stopComputer(ownerId: string) {
  await (await requireProvider(ownerId)).stop(computerName(ownerId));
}

export async function resetComputer(ownerId: string) {
  await (await requireProvider(ownerId)).destroy(computerName(ownerId));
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
