import { assertNever } from '@lab/protocol/assert';
import { type Sender, wantsAnswer } from '@lab/protocol/messages';

import type { Row } from './transcript';

export type Reader = {
  me: string | undefined;
  owner: { name: string } | undefined;
};

export function speakerOf(sender: Sender, { me, owner }: Reader) {
  switch (sender.kind) {
    case 'agent':
      return { mine: false, name: sender.name };
    case 'owner':
      return { mine: owner === undefined, name: owner?.name };
    case 'person':
      return sender.id === me
        ? { mine: true, name: undefined }
        : { mine: false, name: sender.name };
    case 'schedule':
      return { mine: owner === undefined, name: 'Scheduled task' };
    default:
      return assertNever(sender);
  }
}

export function askedByMe(rows: readonly Row[], reader: Reader) {
  const asked = rows.findLast(
    (row) => row.kind === 'message' && !row.queued && wantsAnswer(row.sender)
  );

  return asked?.kind === 'message'
    ? speakerOf(asked.sender, reader).mine
    : reader.owner === undefined;
}
