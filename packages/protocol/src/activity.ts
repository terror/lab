import type {
  AgentState,
  ConversationView,
  InboxState,
  LiveState,
} from '@earendil-works/pi-durable';

import { awaitsUser } from './tools';

export type ChatActivity = 'asking' | 'idle' | 'running' | 'stalled';

export const listedActivities = [
  'idle',
  'running',
  'unread',
  'waiting',
] as const;

export type ListedActivity = (typeof listedActivities)[number];

export type LiveCall =
  | NonNullable<LiveState['nestedTools']>[number]
  | NonNullable<LiveState['tools']>[number];

export const docKinds = {
  agent: 'pi.agent',
  inbox: 'pi.inbox',
  live: 'pi.live',
} as const;

type Docs = Pick<ConversationView, 'docs'> | undefined;

export function agentState(view: Docs) {
  return view?.docs[docKinds.agent] as AgentState | undefined;
}

export function inboxState(view: Docs) {
  return view?.docs[docKinds.inbox] as InboxState | undefined;
}

export function liveState(view: Docs) {
  return view?.docs[docKinds.live] as LiveState | undefined;
}

export function liveCalls(live: LiveState | undefined): LiveCall[] {
  return [...(live?.tools ?? []), ...(live?.nestedTools ?? [])];
}

export function asksUser({ details, name, status }: LiveCall) {
  return (
    (status === 'running' || status === 'sleeping') && awaitsUser(name, details)
  );
}

export function hasQueued(inbox: InboxState | undefined) {
  return inbox?.items.some(({ mode }) => mode !== 'write') === true;
}

export function chatActivity(
  live: LiveState | undefined,
  inbox: InboxState | undefined
): ChatActivity {
  if (live?.run) {
    return liveCalls(live).some(asksUser) ? 'asking' : 'running';
  }

  return hasQueued(inbox) ? 'stalled' : 'idle';
}

export function listedActivity({
  running,
  unread,
  waiting,
}: {
  running: boolean;
  unread: boolean;
  waiting: boolean;
}): ListedActivity {
  if (waiting) {
    return 'waiting';
  }

  if (running) {
    return 'running';
  }

  return unread ? 'unread' : 'idle';
}
