import type { Preferences } from '@lab/protocol/preferences';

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

export function chatActivity(
  {
    running,
    unread,
    waiting,
  }: { running: boolean; unread: boolean; waiting: boolean },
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

export function conversationTitle(title: string | null | undefined) {
  return title ?? 'Untitled chat';
}
