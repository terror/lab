import { useUserId } from '@/lib/data/auth';
import { useConversationSummary } from '@/lib/data/conversations';
import type { ChatPerson } from '@/lib/data/sharing';
import { useCallback } from 'react';

export type SpeakerOf = (author?: ChatPerson) => ChatPerson | undefined;

export function useSpeakers(id: number): SpeakerOf {
  const { data } = useConversationSummary(id);

  const me = useUserId();

  const owned = data?.owned;

  const shared = data?.shared;

  return useCallback(
    (author) => {
      const speaker = author ?? (owned === false ? shared?.owner : undefined);

      if (!speaker || speaker.id === me) {
        return undefined;
      }

      const known = [shared?.owner, ...(shared?.people ?? [])];

      return known.find((person) => person?.id === speaker.id) ?? speaker;
    },
    [me, owned, shared]
  );
}
