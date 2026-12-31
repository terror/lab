import {
  type QueueState,
  QueuedMessage,
  UserMessage,
} from '@/components/chat/user-message';
import { queuedMessages } from '@/lib/chat/bubbles';
import { type SpeakerOf, senderSpeaker } from '@/lib/chat/speakers';
import { cancelSubmission } from '@/lib/data/chat-requests';
import type { InboxState } from '@earendil-works/pi-durable';
import { useMutation } from '@tanstack/react-query';
import type { ComponentProps } from 'react';

function CancelableMessage({
  id,
  submission,
  ...message
}: Omit<ComponentProps<typeof QueuedMessage>, 'onCancel'> & {
  id: number;
  submission: number;
}) {
  const cancel = useMutation({
    mutationFn: () => cancelSubmission(id, submission),
  });

  return (
    <QueuedMessage
      {...message}
      onCancel={
        cancel.isPending || cancel.isSuccess ? undefined : () => cancel.mutate()
      }
    />
  );
}

function queueState(
  { bubble, mode }: ReturnType<typeof queuedMessages>[number],
  first: boolean,
  stalled: boolean
): QueueState {
  if (stalled) {
    return 'unsent';
  }

  if (mode === 'steer') {
    return 'steering';
  }

  return first && bubble.sender.kind === 'person' ? 'next' : 'queued';
}

export function QueuedMessages({
  id,
  inbox,
  onSend,
  speakerOf,
  stalled,
}: {
  id: number;
  inbox: InboxState | undefined;
  onSend: () => void;
  speakerOf: SpeakerOf;
  stalled: boolean;
}) {
  const messages = queuedMessages(inbox);

  const first = messages.find(({ mode }) => mode !== 'write');

  return messages.map((message) => {
    const { bubble, mode, submission } = message;

    const speaker = speakerOf(bubble.sender);

    if (mode === 'write') {
      return <UserMessage key={bubble.id} bubble={bubble} speaker={speaker} />;
    }

    const props = {
      bubble,
      speaker: senderSpeaker(bubble.sender, speakerOf),
      state: queueState(message, message === first, stalled),
    };

    if (speaker) {
      return <QueuedMessage key={bubble.id} {...props} />;
    }

    return (
      <CancelableMessage
        key={bubble.id}
        {...props}
        id={id}
        onSend={message === first ? () => onSend() : undefined}
        submission={submission}
      />
    );
  });
}
