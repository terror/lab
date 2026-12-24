import type { InboxState, LiveState } from '@earendil-works/pi-durable';

import { awaitsUser } from './details';

export type ChatActivity = 'asking' | 'idle' | 'running' | 'stalled';

export type LiveCall =
  | NonNullable<LiveState['nestedTools']>[number]
  | NonNullable<LiveState['tools']>[number];

export function liveCalls(live: LiveState | undefined): LiveCall[] {
  return [...(live?.tools ?? []), ...(live?.nestedTools ?? [])];
}

export function asksUser({ details, name, status }: LiveCall) {
  return status === 'running' && awaitsUser(name, details);
}

export function chatActivity(
  live: LiveState | undefined,
  inbox: InboxState | undefined
): ChatActivity {
  if (live?.run) {
    return liveCalls(live).some(asksUser) ? 'asking' : 'running';
  }

  return inbox?.items.some(({ mode }) => mode !== 'write') ? 'stalled' : 'idle';
}
