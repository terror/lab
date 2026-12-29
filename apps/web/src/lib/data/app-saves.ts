import type { AppEvents } from '@lab/protocol/schemas';

import { client } from './client';
import { LONGEST_AWAY_MS, followEvents } from './event-source';

export type OnSaved = (key?: string) => void;

type Follower = { artifactId: string; onSaved: OnSaved };

type Stream = {
  followers: Set<Follower>;
  ready: boolean;
  stop: () => void;
};

const streams = new Map<number, Stream>();

function openStream(conversationId: number) {
  const followers = new Set<Follower>();

  const stream: Stream = {
    followers,
    ready: false,
    stop: followEvents<AppEvents>(
      () =>
        client.conversations[':id']['app-events'].$url({
          param: { id: String(conversationId) },
        }),
      {
        json: {
          saved: ({ artifactId, key }) => {
            for (const follower of followers) {
              if (follower.artifactId === artifactId) {
                follower.onSaved(key);
              }
            }
          },
        },
        text: {
          ready: () => {
            stream.ready = true;

            for (const { onSaved } of followers) {
              onSaved();
            }
          },
        },
      },
      () => {
        stream.ready = false;
      },
      LONGEST_AWAY_MS
    ),
  };

  streams.set(conversationId, stream);

  return stream;
}

export function followSaves(
  conversationId: number,
  artifactId: string,
  onSaved: OnSaved
) {
  const stream = streams.get(conversationId) ?? openStream(conversationId);

  const follower = { artifactId, onSaved };

  stream.followers.add(follower);

  if (stream.ready) {
    onSaved();
  }

  return () => {
    stream.followers.delete(follower);

    if (stream.followers.size === 0 && streams.get(conversationId) === stream) {
      streams.delete(conversationId);
      stream.stop();
    }
  };
}
