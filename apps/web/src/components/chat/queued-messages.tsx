import { QueuedMessage } from '@/components/chat/user-message';
import { queuedMessages } from '@/lib/chat/bubbles';
import { cancelSubmission } from '@/lib/data/chat-requests';
import type { InboxState } from '@earendil-works/pi-durable';
import { useMutation } from '@tanstack/react-query';

export function QueuedMessages({
  id,
  inbox,
  onSend,
  reader,
  stalled,
}: {
  id: number;
  inbox: InboxState | undefined;
  onSend: () => void;
  reader: boolean;
  stalled: boolean;
}) {
  const cancel = useMutation({
    mutationFn: (submission: number) => cancelSubmission(id, submission),
  });

  const canceling = cancel.isError ? undefined : cancel.variables;

  return queuedMessages(inbox).map(({ bubble, submission }, index) => (
    <QueuedMessage
      key={bubble.id}
      bubble={bubble}
      onCancel={
        reader || submission === canceling
          ? undefined
          : () => cancel.mutate(submission)
      }
      onSend={reader || index > 0 ? undefined : () => onSend()}
      stalled={stalled}
    />
  ));
}
