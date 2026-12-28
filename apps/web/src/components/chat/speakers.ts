import { useUserId } from '@/lib/data/auth';
import { useConversationSummary } from '@/lib/data/conversations';
import type { ChatPerson } from '@/lib/data/sharing';
import { useCallback, useMemo } from 'react';

const tones = [
  { ink: 'text-person-1', wash: 'bg-person-1/10 text-person-1' },
  { ink: 'text-person-2', wash: 'bg-person-2/10 text-person-2' },
  { ink: 'text-person-3', wash: 'bg-person-3/10 text-person-3' },
  { ink: 'text-person-4', wash: 'bg-person-4/10 text-person-4' },
  { ink: 'text-person-5', wash: 'bg-person-5/10 text-person-5' },
  { ink: 'text-person-6', wash: 'bg-person-6/10 text-person-6' },
];

export type Speaker = ChatPerson & {
  label?: string;
  tone?: (typeof tones)[number];
};

export type SpeakerOf = (author?: ChatPerson) => Speaker | undefined;

function firstName(name: string) {
  return name.trim().split(/\s+/)[0];
}

export function speakersIn({
  owner,
  people,
}: {
  owner: ChatPerson | null;
  people: readonly ChatPerson[];
}): Speaker[] {
  const everyone = [...(owner ? [owner] : []), ...people];

  return everyone.map((person, index) => {
    const label = firstName(person.name);

    const alike = everyone.filter(({ name }) => firstName(name) === label);

    return {
      ...person,
      label: alike.length > 1 ? person.name : label,
      tone: tones[index % tones.length],
    };
  });
}

export function useSpeakers(id: number): SpeakerOf {
  const { data } = useConversationSummary(id);

  const me = useUserId();

  const owned = data?.owned;

  const shared = data?.shared;

  const speakers = useMemo(() => (shared ? speakersIn(shared) : []), [shared]);

  return useCallback(
    (author) => {
      const speaker = author ?? (owned === false ? shared?.owner : undefined);

      if (!speaker || speaker.id === me) {
        return undefined;
      }

      return speakers.find((person) => person.id === speaker.id) ?? speaker;
    },
    [me, owned, shared, speakers]
  );
}
