import { authClient, useUserId } from '@/lib/data/auth';
import { useConversationSummary } from '@/lib/data/conversations';
import { type ChatPerson, useWorkspacePeople } from '@/lib/data/sharing';
import { labeled } from '@lab/protocol/mentions';
import type { Sender } from '@lab/protocol/messages';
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

export type SpeakerOf = (sender: Sender) => Speaker | undefined;

export function senderSpeaker(
  sender: Sender,
  speakerOf: SpeakerOf
): Speaker | undefined {
  return sender.kind === 'agent'
    ? { id: 'agent', image: null, name: sender.name }
    : speakerOf(sender);
}

export function speakersIn({
  owner,
  people,
}: {
  owner: ChatPerson | null;
  people: readonly ChatPerson[];
}): Speaker[] {
  const everyone = [...(owner ? [owner] : []), ...people];

  return labeled(everyone).map((person, index) => ({
    ...person,
    tone: tones[index % tones.length],
  }));
}

export function mentionLabels(
  names: readonly string[],
  people?: readonly Speaker[]
) {
  return new Map([
    ...names.map((name) => [name, undefined] as const),
    ...(people
      ? [
          ['Lab', undefined] as const,
          ...people.map(
            ({ label, name, tone }) => [label ?? name, tone?.wash] as const
          ),
        ]
      : []),
  ]);
}

const nobody: Speaker[] = [];

export function useSpeakersIn(id: number | undefined) {
  const { data } = useConversationSummary(id);

  const shared = data?.shared;

  return useMemo(() => (shared ? speakersIn(shared) : nobody), [shared]);
}

export function useOthers(id: number) {
  const me = useUserId();

  return useSpeakersIn(id).filter((person) => person.id !== me);
}

export function useChosen(ids: readonly string[]) {
  const user = authClient.useSession().data?.user;

  const { data } = useWorkspacePeople();

  if (!user) {
    return nobody;
  }

  const { id, image = null, name } = user;

  return speakersIn({
    owner: { id, image, name },
    people: (data?.people ?? []).filter((person) => ids.includes(person.id)),
  }).slice(1);
}

export function useSpeakers(id: number): SpeakerOf {
  const { data } = useConversationSummary(id);

  const me = useUserId();

  const owned = data?.owned;

  const shared = data?.shared;

  const speakers = useSpeakersIn(id);

  return useCallback(
    (sender) => {
      const owner = owned === false ? shared?.owner : undefined;

      const speaker =
        sender.kind === 'person'
          ? { id: sender.id, image: null, name: sender.name }
          : owner;

      if (!speaker || speaker.id === me) {
        return undefined;
      }

      return speakers.find((person) => person.id === speaker.id) ?? speaker;
    },
    [me, owned, shared, speakers]
  );
}
