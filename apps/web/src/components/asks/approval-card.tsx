import {
  ApprovalPrompt,
  type ApprovedAnswer,
  type Decision,
} from '@/components/asks/approval-prompt';
import { ApprovalRequests } from '@/components/asks/approval-requests';
import { Button } from '@/components/ui/button';
import { undecided } from '@/lib/chat/approvals';
import { ReadOnly } from '@/lib/chat/read-only';
import { useDecisions } from '@/lib/data/chat-requests';
import { chooseTools, useConnectorsUpdate } from '@/lib/data/connectors';
import { undoToast } from '@/lib/feel/notify';
import {
  APPROVED,
  type Approval,
  DENIED,
  type ScriptApproval,
} from '@lab/protocol/details';
import { useContext, useState } from 'react';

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
  approvals,
  approved,
  conversationId,
}: {
  active: boolean;
  approvals: readonly ScriptApproval[];
  approved?: ApprovedAnswer;
  conversationId: number;
}) {
  const active = !useContext(ReadOnly) && asking;

  const [left, setLeft] = useState<ReadonlySet<string>>(new Set());

  const send = useDecisions(conversationId);

  const sent = new Map(
    (send.isSuccess ? send.variables : []).map(({ answer, callId }) => [
      callId,
      answer,
    ])
  );

  const known = approvals.map((approval) => ({
    ...approval,
    decision: approval.decision ?? sent.get(approval.callId),
  }));

  const open = undecided(known);

  const [first, ...others] = open.length > 0 ? open : known;

  if (!first) {
    return null;
  }

  const locked = !active || send.isPending;

  const onAnswer = (decision: Decision) =>
    send.mutate(
      open.map(({ callId }) => ({
        answer: left.has(callId) ? DENIED : decision,
        callId,
      }))
    );

  const always = first.tool && (
    <AlwaysApprove
      disabled={locked || open.every(({ callId }) => left.has(callId))}
      onAllowed={() => onAnswer(APPROVED)}
      tool={first.tool}
    />
  );

  if (others.length === 0) {
    return (
      <ApprovalPrompt
        active={active}
        approval={first}
        approved={approved}
        decision={first.decision}
        locked={locked}
        onAnswer={onAnswer}
      >
        {always}
      </ApprovalPrompt>
    );
  }

  return (
    <ApprovalRequests
      active={active}
      approvals={[first, ...others]}
      left={left}
      locked={locked}
      onAnswer={onAnswer}
      onToggle={(callId) =>
        setLeft((last) => last.symmetricDifference(new Set([callId])))
      }
    >
      {always}
    </ApprovalRequests>
  );
}
