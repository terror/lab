import type { Context } from '@earendil-works/chord/context';
import {
  type Harness,
  type JsonObject,
  type SessionDocFamilyToken,
  type Tx,
  defineDocFamily,
} from '@earendil-works/pi-durable';
import {
  type Preferences,
  defaultPreferences,
} from '@lab/protocol/preferences';

import { type NetworkMode, defaultNetwork } from '../network';

type Memory = {
  apart?: boolean;
  chatId?: number;
  createdAt: number;
  details?: string;
  id: string;
  projectId?: number;
  stale?: boolean;
  text: string;
  updatedAt?: number;
};

export type MemoryState = {
  instructions: string;
  memories: Memory[];
  referenceChats?: boolean;
  tidied?: { at: number; merges: { from: Memory[]; id: string }[] };
};

export type Skill = {
  createdAt: number;
  description: string;
  id: string;
  instructions: string;
  name: string;
  updatedAt: number;
};

export type SkillsState = { skills: Skill[] };

export type Mac = { ask: boolean; folder: string; id: string; name: string };

function userDoc<T extends JsonObject>(name: string, initial: () => T) {
  return defineDocFamily<T, null>({
    checkpointWhen: () => true,
    family: true,
    initial: () => initial(),
    kind: `lab.user.${name}`,
    scope: 'session',
    version: 1,
  });
}

export const userDocs = {
  computer: userDoc<{ mac?: Mac; network: NetworkMode }>('computer', () => ({
    network: defaultNetwork,
  })),
  memory: userDoc<MemoryState>('memory', () => ({
    instructions: '',
    memories: [],
  })),
  preferences: userDoc<Preferences>('preferences', () => defaultPreferences),
  profile: userDoc<{ timezone: string }>('profile', () => ({
    timezone: 'UTC',
  })),
  skills: userDoc<SkillsState>('skills', () => ({ skills: [] })),
};

const userDocEntries =
  Object.entries<SessionDocFamilyToken<JsonObject, null>>(userDocs);

export async function readUserDocs(
  harness: Harness,
  ownerId: string,
  context: Context
) {
  return Object.fromEntries(
    await Promise.all(
      userDocEntries.map(
        async ([name, doc]) =>
          [name, await harness.snapshot(doc, ownerId, context)] as const
      )
    )
  );
}

export async function retireUserDocs(tx: Tx, ownerId: string) {
  for (const [, doc] of userDocEntries) {
    await tx.retireDoc(doc, ownerId);
  }
}
