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

type Tool = NonNullable<Approval['tool']>;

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

  const choose = useConnectorsUpdate(chooseTools);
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

  const locked = !active || choose.isPending || send.isPending;

  const onAnswer = (decision: Decision) =>
    send.mutate(
      open.map(({ callId }) => ({
        answer: left.has(callId) ? DENIED : decision,
        callId,
      }))
    );

  const onAlways = async ({ connector, name }: Tool) => {
    await choose.mutateAsync({ choices: { [name]: 'allow' }, id: connector });

    onAnswer(APPROVED);

    undoToast(`Lab won’t ask before using ${name} again.`, () =>
      choose.mutate({ choices: { [name]: 'ask' }, id: connector })
    );
  };

  const { tool } = first;

  const always = tool && (
    <Button
      disabled={locked || open.every(({ callId }) => left.has(callId))}
      onClick={() => void onAlways(tool).catch(() => undefined)}
      size='sm'
      variant='quiet'
    >
      Always approve
    </Button>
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
