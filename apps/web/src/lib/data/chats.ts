import type { Preferences } from '@lab/protocol/preferences';
import type { InferResponseType } from 'hono/client';

import type { client } from './client';

type Activity = 'idle' | 'running' | 'unread' | 'waiting';

export const activityLabels: Record<Activity, string | undefined> = {
  idle: undefined,
  running: 'Running',
  unread: 'Unread',
  waiting: 'Needs you',
};

export const chatSorts = [
  { label: 'Recent activity', value: 'activity' },
  { label: 'Date created', value: 'created' },
  { label: 'Title', value: 'title' },
] as const satisfies readonly {
  label: string;
  value: Preferences['chatSort'];
}[];

type Marks = Pick<
  InferResponseType<
    typeof client.conversations.$get,
    200
  >['conversations'][number],
  'id' | 'running' | 'unread' | 'waiting'
>;

type Active = InferResponseType<
  typeof client.conversations.active.$get,
  200
>['chats'][number];

export function chatActivity(
  { running, unread, waiting }: Omit<Marks, 'id'>,
  selected = false
): Activity {
  if (waiting) {
    return 'waiting';
  }

  if (running) {
    return 'running';
  }

  return unread && !selected ? 'unread' : 'idle';
}

export const ACTIVE_CHATS_MS = 2_000;

export const IDLE_CHATS_MS = 30_000;

export function markActive<T extends Marks>(
  chats: readonly T[],
  active: readonly Active[] | undefined
) {
  const waiting = new Map(active?.map((chat) => [chat.id, chat.waiting]));

  return chats.map((chat) => {
    const asks = waiting.get(chat.id);

    if (asks !== undefined) {
      return { ...chat, running: true, unread: false, waiting: asks };
    }

    return active && chat.waiting ? { ...chat, waiting: false } : chat;
  });
}

export function hasStaleRun(
  chats: readonly Marks[],
  active: readonly Active[] | undefined
) {
  const ids = new Set(active?.map(({ id }) => id));

  return chats.some(({ id, running }) => running && !ids.has(id));
}

export function activeKey(active: readonly Active[] | undefined) {
  return active?.map(({ id, title }) => `${id}:${title}`).join('\n');
}
