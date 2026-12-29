import { type SpeakerOf, bubbleSpeaker } from '@/components/chat/speakers';
import { QueuedMessage, UserMessage } from '@/components/chat/user-message';
import { queuedMessages } from '@/lib/chat/bubbles';
import { cancelSubmission } from '@/lib/data/chat-requests';
import type { InboxState } from '@earendil-works/pi-durable';
import { useMutation } from '@tanstack/react-query';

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
  const cancel = useMutation({
    mutationFn: (submission: number) => cancelSubmission(id, submission),
  });

  const canceling = cancel.isError ? undefined : cancel.variables;

  const messages = queuedMessages(inbox);

  const first = messages.find(({ said }) => !said);

  return messages.map((message) => {
    const { bubble, said, submission } = message;

    const speaker = speakerOf(bubble.author);

    if (said) {
      return <UserMessage key={bubble.id} bubble={bubble} speaker={speaker} />;
    }

    return (
      <QueuedMessage
        key={bubble.id}
        bubble={bubble}
        next={message === first}
        onCancel={
          speaker || submission === canceling
            ? undefined
            : () => cancel.mutate(submission)
        }
        onSend={speaker || message !== first ? undefined : () => onSend()}
        speaker={bubbleSpeaker(bubble, speakerOf)}
        stalled={stalled}
      />
    );
  });
}
