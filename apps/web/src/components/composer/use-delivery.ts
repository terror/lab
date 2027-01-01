import type { useAttachmentIntake } from '@/components/composer/attachment-intake';
import { useDictation } from '@/components/composer/dictation';
import {
  type Delivery,
  pendingDelivery,
} from '@/components/composer/dictation-state';
import { notifyError } from '@/lib/feel/notify';
import { attachmentLimitMessage } from '@lab/protocol/attachments';
import {
  type Dispatch,
  type SetStateAction,
  useEffect,
  useEffectEvent,
} from 'react';

export function useDelivery({
  blank,
  intake,
  onDraftChange,
  senders,
  submitting,
}: {
  blank: boolean;
  intake: ReturnType<typeof useAttachmentIntake>;
  onDraftChange: Dispatch<SetStateAction<string>>;
  senders: Record<Delivery, (() => void) | undefined>;
  submitting: boolean;
}) {
  const dictation = useDictation(onDraftChange);

  const empty = blank && !dictation.holding;

  const waiting = submitting || intake.waiting;

  const unready = empty || waiting;

  const pending = pendingDelivery(dictation.state);

  const written = dictation.state.kind === 'written';

  const blocked = unready || pending !== undefined;

  const deliver = (delivery: Delivery) => {
    if (unready) {
      return;
    }

    if (intake.room < 0) {
      notifyError(attachmentLimitMessage);
      return;
    }

    dictation.cancel();
    senders[delivery]?.();
  };

  const send = (delivery: Delivery) => {
    if (blocked) {
      return;
    }

    if (dictation.holding) {
      dictation.stop(delivery);
      return;
    }

    deliver(delivery);
  };

  const settle = useEffectEvent((delivery: Delivery) => {
    dictation.cancel();
    deliver(delivery);
  });

  useEffect(() => {
    if (pending && written && !waiting) {
      settle(pending);
    }
  }, [pending, waiting, written]);

  return {
    blocked,
    dictation,
    empty,
    send,
    sending: submitting || pending !== undefined,
  };
}
