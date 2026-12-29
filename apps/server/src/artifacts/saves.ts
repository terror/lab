import type { ConversationId } from '@earendil-works/pi-durable';
import type { AppEvents } from '@lab/protocol/schemas';
import type { Context } from 'hono';

import { openStream, watching } from '../chats/event-streams';
import { eventSender, liveStream, onAbort } from '../http/live-stream';

type Listener = (saved: AppEvents['saved']) => void;

const listeners = new Map<ConversationId, Set<Listener>>();

function listen(id: ConversationId, listener: Listener) {
  const listening = listeners.get(id) ?? new Set<Listener>();

  listeners.set(id, listening.add(listener));

  return () => {
    listening.delete(listener);

    if (listening.size === 0) {
      listeners.delete(id);
    }
  };
}

export function announceSave(id: ConversationId, saved: AppEvents['saved']) {
  for (const listener of listeners.get(id) ?? []) {
    listener(saved);
  }
}

export function streamSaves(c: Context, id: ConversationId, userId: string) {
  return liveStream(
    c,
    openStream(userId),
    (headers) => watching(headers, id),
    async (stream, signal) => {
      const send = eventSender<AppEvents>(stream);

      onAbort(
        signal,
        listen(id, (saved) => void send('saved', saved))
      );

      await send('ready', '');

      await new Promise<void>((resolve) => {
        onAbort(signal, resolve);
      });
    }
  );
}
