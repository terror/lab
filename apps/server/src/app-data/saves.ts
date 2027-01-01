import type { ConversationId } from '@earendil-works/pi-durable';
import type { AppEvents } from '@lab/protocol/schemas';
import type { Context } from 'hono';

import { type AppPlace, canOpenApp } from '../core/records';
import { report } from '../core/report';
import { eventSender, liveStream, onAbort } from '../http/live-stream';
import { openStream, watching } from '../http/user-streams';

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

export function announceSave(
  { artifactId, conversationId }: AppPlace,
  key: string
) {
  for (const listener of listeners.get(conversationId) ?? []) {
    listener({ artifactId, key });
  }
}

export function streamSaves(c: Context, id: ConversationId, userId: string) {
  return liveStream(
    c,
    openStream(userId),
    (headers) => watching(headers, id, canOpenApp),
    async (stream, signal) => {
      const send = eventSender<AppEvents>(stream);

      const pass = async (saved: AppEvents['saved']) => {
        if (await canOpenApp(userId, id, saved.artifactId)) {
          await send('saved', saved);
        }
      };

      onAbort(
        signal,
        listen(id, (saved) => void pass(saved).catch(report))
      );

      await send('ready', '');

      await new Promise<void>((resolve) => {
        onAbort(signal, resolve);
      });
    }
  );
}
