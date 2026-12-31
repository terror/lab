import { Answered } from '@/components/asks/answered';
import {
  Decided,
  type Decision,
  Scope,
} from '@/components/asks/approval-prompt';
import { NeedsYou } from '@/components/asks/needs-you';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { cn } from '@/lib/utils';
import { approvalTitle, undecided } from '@lab/protocol/approvals';
import type { ScriptApproval } from '@lab/protocol/details';
import { type ReactNode, useState } from 'react';

const FOLDED = 5;

function Request({
  approval: { summary },
  disabled,
  included,
  onToggle,
}: {
  approval: ScriptApproval;
  disabled: boolean;
  included: boolean;
  onToggle: () => void;
}) {
  return (
    <li className='border-t py-2.5 first:border-t-0 first:pt-0 last:pb-0'>
      <label className='flex gap-3'>
        <Checkbox
          checked={included}
          className='mt-0.5'
          disabled={disabled}
          onCheckedChange={onToggle}
        />
        <div
          className={cn(
            'flex min-w-0 flex-col gap-1 text-sm text-muted-foreground transition-opacity',
            !included && 'line-through opacity-60'
          )}
        >
          {summary.length > 0 ? <Scope summary={summary} /> : 'No details'}
        </div>
      </label>
    </li>
  );
}

function Receipt({ approvals }: { approvals: readonly ScriptApproval[] }) {
  const approved = approvals.filter(
    ({ decision }) => decision === 'approved'
  ).length;

  if (approved === 0) {
    return <Decided decision='denied' />;
  }

  return (
    <Decided decision='approved'>
      {approved === approvals.length
        ? 'Approved'
        : `Approved ${approved} of ${approvals.length}`}
    </Decided>
  );
}

export function ApprovalRequests({
  active,
  approvals,
  children,
  left,
  locked,
  onAnswer,
  onToggle,
}: {
  active: boolean;
  approvals: readonly [ScriptApproval, ...ScriptApproval[]];
  children?: ReactNode;
  left: ReadonlySet<string>;
  locked: boolean;
  onAnswer: (decision: Decision) => void;
  onToggle: (callId: string) => void;
}) {
  const [unfolded, setUnfolded] = useState(false);

  const count = approvals.length;

  const included = approvals.filter(({ callId }) => !left.has(callId)).length;

  const title = approvalTitle(approvals[0].action, count);

  const shown = unfolded ? approvals : approvals.slice(0, FOLDED);

  return (
    <Answered
      answer={
        undecided(approvals).length > 0 ? undefined : (
          <Receipt approvals={approvals} />
        )
      }
      prompt={title}
    >
      <NeedsYou active={active} title={title}>
        <ul className='flex flex-col'>
          {shown.map((approval) => (
            <Request
              key={approval.callId}
              approval={approval}
              disabled={locked}
              included={!left.has(approval.callId)}
              onToggle={() => onToggle(approval.callId)}
            />
          ))}
        </ul>
        {shown.length < count && (
          <Button
            className='self-start'
            onClick={() => setUnfolded(true)}
            size='sm'
            variant='quiet'
          >
            Show all {count}
          </Button>
        )}
        {included > 0 && included < count && (
          <p className='text-sm text-muted-foreground'>
            Anything you leave out will be denied.
          </p>
        )}
        <div className='flex flex-wrap gap-2'>
          <Button
            disabled={locked || included === 0}
            onClick={() => onAnswer('approved')}
            size='sm'
            variant='outline'
          >
            Approve {included > 0 && included}
          </Button>
          <Button
            disabled={locked}
            onClick={() => onAnswer('denied')}
            size='sm'
            variant='outline'
          >
            Deny all
          </Button>
          {children}
        </div>
      </NeedsYou>
    </Answered>
  );
}
