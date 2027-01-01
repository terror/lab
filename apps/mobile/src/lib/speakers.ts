import { assertNever } from '@lab/protocol/assert';
import type { Sender } from '@lab/protocol/messages';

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
