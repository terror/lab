import type { ConversationId } from '@earendil-works/pi-durable';
import type { ComputerPlace } from '@lab/protocol/details';
import { posix } from 'node:path';

import { requireChat } from '../core/records';
import { FIRST_WORKSPACE, workspaceOf } from '../core/workspaces';
import { requireProvider, providerFor } from './active-provider';
import { type MacChange, macOf, macTools } from './mac';
import type { SandboxComputer, SandboxProvider } from './provider';
import { computerOf } from './service';

type CloudComputer = SandboxComputer & {
  chat: string;
  mac?: undefined;
  ownerId: string;
  provider: SandboxProvider;
};

type MacComputer = SandboxComputer & {
  chat: string;
  mac: ReturnType<typeof macTools>;
  ownerId: string;
  provider: ReturnType<typeof macTools>['provider'];
};

export type Computer = CloudComputer | MacComputer;

export type Where = {
  change?: MacChange;
  conversationId: ConversationId;
  place: ComputerPlace;
};

async function macFor(workspaceId: number, ownerId: string) {
  return workspaceId === FIRST_WORKSPACE ? macOf(ownerId) : undefined;
}

export async function computersOf(workspaceId: number, ownerId: string) {
  const [mac, provider] = await Promise.all([
    macFor(workspaceId, ownerId),
    providerFor(workspaceId, ownerId),
  ]);

  return {
    cloud: provider !== undefined,
    local: provider?.local === true,
    mac,
  };
}

export async function requireMac(workspaceId: number, ownerId: string) {
  if (workspaceId !== FIRST_WORKSPACE) {
    throw new Error("Chats in this workspace can't use the user's Mac.");
  }

  const mac = await macOf(ownerId);

  if (!mac) {
    throw new Error(
      "The user hasn't let Lab use their Mac. They can turn it on in the Lab app on it, in Settings, under Computer."
    );
  }

  return mac;
}

export async function computerFor({
  change,
  conversationId,
  place,
}: Where): Promise<Computer> {
  const { id, ownerId } = await requireChat(conversationId);

  const computer = computerOf(ownerId);

  if (place === 'mac') {
    const mac = await requireMac(await workspaceOf(id), ownerId);

    const tools = macTools(ownerId, mac, change);

    return {
      ...computer,
      chat: mac.folder,
      mac: tools,
      ownerId,
      provider: tools.provider,
    };
  }

  const provider = await requireProvider(await workspaceOf(id), ownerId);

  await provider.network(computer);

  return { ...computer, chat: `chats/${id}`, ownerId, provider };
}

export function resolvePath({ chat, mac }: Computer, path: string) {
  if (mac && path.startsWith('~/')) {
    return path;
  }

  return path.startsWith('/') ? posix.normalize(path) : posix.join(chat, path);
}

export function shownPath({ chat }: Computer, path: string) {
  const relative = posix.relative(chat, path);

  return relative.startsWith('..') || posix.isAbsolute(relative)
    ? path
    : relative;
}
