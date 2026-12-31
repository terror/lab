import { Answered } from '@/components/asks/answered';
import { NeedsYou } from '@/components/asks/needs-you';
import { Button } from '@/components/ui/button';
import { ClampedText } from '@/components/ui/clamped-text';
import type { Approval } from '@lab/protocol/details';
import { Check, X } from 'lucide-react';
import type { ReactNode } from 'react';

export type ApprovedAnswer = { answer: ReactNode; prompt: string };

export type Decision = NonNullable<Approval['decision']>;

const decisions = {
  approved: { icon: Check, label: 'Approved' },
  denied: { icon: X, label: 'Denied' },
};

export function Decided({
  decision,
  children = decisions[decision].label,
}: {
  children?: ReactNode;
  decision: Decision;
}) {
  const { icon: Icon } = decisions[decision];

  return (
    <>
      <Icon aria-hidden='true' className='size-4 shrink-0' />
      {children}
    </>
  );
}

export function Scope({ summary }: { summary: readonly string[] }) {
  return summary.map((line) => <ClampedText key={line}>{line}</ClampedText>);
}

export function ApprovalPrompt({
  active,
  approval,
  approved,
  children,
  locked,
  onAnswer,
}: {
  active: boolean;
  approval: Pick<Approval, 'action' | 'decision' | 'summary'>;
  approved?: ApprovedAnswer;
  children?: ReactNode;
  locked: boolean;
  onAnswer: (decision: Decision) => void;
}) {
  const { decision } = approval;

  const answer = decision && <Decided decision={decision} />;

  const settled = decision === 'approved' ? approved : undefined;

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
            onClick={() => onAnswer('approved')}
            size='sm'
            variant='outline'
          >
            Approve
          </Button>
          <Button
            disabled={locked}
            onClick={() => onAnswer('denied')}
            size='sm'
            variant='outline'
          >
            Deny
          </Button>
          {children}
        </div>
      </NeedsYou>
    </Answered>
  );
}
