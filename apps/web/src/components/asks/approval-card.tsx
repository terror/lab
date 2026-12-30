import {
  ApprovalPrompt,
  type ApprovedAnswer,
} from '@/components/asks/approval-prompt';
import { Button } from '@/components/ui/button';
import { ReadOnly } from '@/lib/chat/read-only';
import { useAnswer } from '@/lib/data/chat-requests';
import { chooseTools, useConnectorsUpdate } from '@/lib/data/connectors';
import { undoToast } from '@/lib/feel/notify';
import { APPROVED, type Approval, DENIED } from '@lab/protocol/details';
import { useContext } from 'react';

function AlwaysApprove({
  disabled,
  onAllowed,
  tool: { connector, name },
}: {
  disabled: boolean;
  onAllowed: () => void;
  tool: NonNullable<Approval['tool']>;
}) {
  const choose = useConnectorsUpdate(chooseTools);

  const undo = () =>
    choose.mutate({ choices: { [name]: 'ask' }, id: connector });

  const allow = async () => {
    await choose.mutateAsync({ choices: { [name]: 'allow' }, id: connector });

    onAllowed();

    undoToast(`Lab won’t ask before using ${name} again.`, undo);
  };

  return (
    <Button
      disabled={disabled || choose.isPending}
      onClick={() => void allow().catch(() => undefined)}
      size='sm'
      variant='quiet'
    >
      Always approve
    </Button>
  );
}

export function ApprovalCard({
  active: asking,
  approval,
  approved,
  callId,
  conversationId,
}: {
  active: boolean;
  approval: Approval;
  approved?: ApprovedAnswer;
  callId: string;
  conversationId: number;
}) {
  const active = !useContext(ReadOnly) && asking;

  const send = useAnswer<typeof APPROVED | typeof DENIED>(
    conversationId,
    callId
  );

  const locked = !active || send.isPending;

  return (
    <ApprovalPrompt
      active={active}
      approval={approval}
      approved={approved}
      decision={
        approval.decision ?? (send.isSuccess ? send.variables : undefined)
      }
      locked={locked}
      onAnswer={(decision) => send.mutate(decision)}
    >
      {approval.tool && (
        <AlwaysApprove
          disabled={locked}
          onAllowed={() => send.mutate(APPROVED)}
          tool={approval.tool}
        />
      )}
    </ApprovalPrompt>
  );
}
