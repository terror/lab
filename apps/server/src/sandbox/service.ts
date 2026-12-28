import { BACKGROUND_CONTEXT } from '@earendil-works/chord/context';
import type { ConversationId } from '@earendil-works/pi-durable';
import { schema } from '@lab/db';
import { type NetworkMode, defaultNetwork, userDocs } from '@lab/harness';
import { and, eq, notExists } from 'drizzle-orm';

import { db } from '../core/db';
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

async function keptFolders(ownerId: string) {
  const { conversation, conversationDeletion } = schema;

  const kept = await db
    .select({ id: conversation.id })
    .from(conversation)
    .where(
      and(
        eq(conversation.ownerId, ownerId),
        notExists(
          db
            .select({ id: conversationDeletion.id })
            .from(conversationDeletion)
            .where(eq(conversationDeletion.id, conversation.id))
        )
      )
    );

  return new Set(kept.map(({ id }) => String(id)));
}

async function removeDeletedChats(
  ownerId: string,
  run: Parameters<SandboxComputer['onResume']>[0]
) {
  const folders = (await run('ls', ['chats']))
    .split('\n')
    .filter((name) => /^\d+$/.test(name));

  if (folders.length === 0) {
    return;
  }

  const kept = await keptFolders(ownerId);

  const deleted = folders.filter((name) => !kept.has(name));

  if (deleted.length > 0) {
    await run('rm', ['-rf', ...deleted.map((name) => `chats/${name}`)]);
  }
}

export function computerOf(ownerId: string): SandboxComputer {
  return {
    name: computerName(ownerId),
    networkMode: () => networkMode(ownerId),
    onResume: (run) => removeDeletedChats(ownerId, run),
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
