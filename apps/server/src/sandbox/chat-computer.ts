import type { ConversationId } from '@earendil-works/pi-durable';
import { posix } from 'node:path';

import { requireChat } from '../core/records';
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

export const places = ['cloud', 'mac'] as const;

export type Place = (typeof places)[number];

export type Where = {
  change?: MacChange;
  conversationId: ConversationId;
  place: Place | undefined;
};

export async function computersOf(ownerId: string) {
  const [mac, provider] = await Promise.all([
    macOf(ownerId),
    providerFor(ownerId),
  ]);

  return { cloud: provider !== undefined, mac };
}

export async function chosenMac(ownerId: string, place: Place | undefined) {
  const { cloud, mac } = await computersOf(ownerId);

  if (place === undefined && cloud && mac) {
    throw new Error(
      'The user has two computers. Set computer to cloud or mac to say which one to use.'
    );
  }

  if (place === 'mac' && !mac) {
    throw new Error(
      "The user hasn't let Lab use their Mac. They can turn it on in the Lab app on it, in Settings, under Computer."
    );
  }

  return place === 'cloud' ? undefined : mac;
}

export async function computerFor({
  change,
  conversationId,
  place,
}: Where): Promise<Computer> {
  const { id, ownerId } = await requireChat(conversationId);

  const computer = computerOf(ownerId);

  const mac = await chosenMac(ownerId, place);

  if (mac) {
    const tools = macTools(ownerId, mac, change);

    return {
      ...computer,
      chat: mac.folder,
      mac: tools,
      ownerId,
      provider: tools.provider,
    };
  }

  const provider = await requireProvider(ownerId);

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
