import { Answered } from '@/components/asks/answered';
import { NeedsYou } from '@/components/asks/needs-you';
import { Button } from '@/components/ui/button';
import { ClampedText } from '@/components/ui/clamped-text';
import { ReadOnly } from '@/lib/chat/read-only';
import { useAnswer } from '@/lib/data/chat-requests';
import { chooseTools, useConnectorsUpdate } from '@/lib/data/connectors';
import { undoToast } from '@/lib/feel/notify';
import { APPROVED, type Approval, DENIED } from '@lab/protocol/details';
import { Check, X } from 'lucide-react';
import { type ReactNode, useContext } from 'react';

export type ApprovedAnswer = { answer: ReactNode; prompt: string };

const decisions = {
  approved: { icon: Check, label: 'Approved' },
  denied: { icon: X, label: 'Denied' },
};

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

function Scope({ summary }: { summary: readonly string[] }) {
  return summary.map((line) => <ClampedText key={line}>{line}</ClampedText>);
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

  const decision =
    approval.decision ?? (send.isSuccess ? send.variables : undefined);

  const shown = decision === undefined ? undefined : decisions[decision];

  const answer = shown && (
    <>
      <shown.icon aria-hidden='true' className='size-4 shrink-0' />
      {shown.label}
    </>
  );

  const settled = decision === APPROVED ? approved : undefined;

  const locked = !active || send.isPending;

  return (
    <Answered
      answer={settled?.answer ?? answer}
      prompt={settled?.prompt ?? approval.action}
    >
      <NeedsYou active={active} title={approval.action}>
        {approval.summary.length > 0 && (
          <div className='flex flex-col gap-1'>
            <Scope summary={approval.summary} />
          </div>
        )}
        <div className='flex flex-wrap gap-2'>
          <Button
            disabled={locked}
            onClick={() => send.mutate(APPROVED)}
            size='sm'
            variant='outline'
          >
            Approve
          </Button>
          <Button
            disabled={locked}
            onClick={() => send.mutate(DENIED)}
            size='sm'
            variant='outline'
          >
            Deny
          </Button>
          {approval.tool && (
            <AlwaysApprove
              disabled={locked}
              onAllowed={() => send.mutate(APPROVED)}
              tool={approval.tool}
            />
          )}
        </div>
      </NeedsYou>
    </Answered>
  );
}
