import type { ListedActivity } from '@lab/protocol/activity';
import type { Preferences } from '@lab/protocol/preferences';
import type { InferResponseType } from 'hono/client';

import type { client } from './client';

export const activityLabels: Record<ListedActivity, string | undefined> = {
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
  'activity' | 'id'
>;

type Active = InferResponseType<
  typeof client.conversations.active.$get,
  200
>['chats'][number];

export const ACTIVE_CHATS_MS = 2_000;

export const IDLE_CHATS_MS = 30_000;

export function markActive<T extends Marks>(
  chats: readonly T[],
  active: readonly Active[] | undefined
): T[] {
  const waiting = new Map(active?.map((chat) => [chat.id, chat.waiting]));

  return chats.map((chat) => {
    const asks = waiting.get(chat.id);

    if (asks !== undefined) {
      return { ...chat, activity: asks ? 'waiting' : 'running' };
    }

    return active && chat.activity === 'waiting'
      ? { ...chat, activity: 'running' }
      : chat;
  });
}

export function hasStaleRun(
  chats: readonly Marks[],
  active: readonly Active[] | undefined
) {
  const ids = new Set(active?.map(({ id }) => id));

  return chats.some(
    ({ activity, id }) =>
      (activity === 'running' || activity === 'waiting') && !ids.has(id)
  );
}

export function activeKey(active: readonly Active[] | undefined) {
  return active?.map(({ id, title }) => `${id}:${title}`).join('\n');
}
