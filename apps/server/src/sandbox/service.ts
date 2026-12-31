import type { ConversationId } from '@earendil-works/pi-durable';
import { type NetworkMode, networkOf, userDocs } from '@lab/harness';

import { readUserDoc } from '../core/user-docs';
import { FIRST_WORKSPACE } from '../core/workspaces';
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
  return networkOf((await readUserDoc(userDocs.computer, ownerId))?.network);
}

export function computerOf(ownerId: string): SandboxComputer {
  return {
    name: computerName(ownerId),
    networkMode: () => networkMode(ownerId),
  };
}

export async function inspectComputer(ownerId: string) {
  const provider = await providerFor(FIRST_WORKSPACE, ownerId);

  return provider?.inspect(computerName(ownerId));
}

export async function applyComputerNetwork(ownerId: string) {
  const provider = await providerFor(FIRST_WORKSPACE, ownerId);

  await provider?.network(computerOf(ownerId));
}

export async function stopComputer(ownerId: string) {
  await (
    await requireProvider(FIRST_WORKSPACE, ownerId)
  ).stop(computerName(ownerId));
}

export async function resetComputer(ownerId: string) {
  await (
    await requireProvider(FIRST_WORKSPACE, ownerId)
  ).destroy(computerName(ownerId));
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
