import {
  type ScriptApproval,
  readApproval,
  readDetails,
} from '@lab/protocol/details';

export function approvalsOf(
  { callId, name }: { callId: string; name: string },
  details: unknown
): ScriptApproval[] {
  if (name === 'codemode') {
    return readDetails('codemode', details)?.approvals ?? [];
  }

  const approval = readApproval(details);

  return approval ? [{ ...approval, callId }] : [];
}

export function undecided(approvals: readonly ScriptApproval[]) {
  return approvals.filter(({ decision }) => decision === undefined);
}

export function approvalGroups(approvals: readonly ScriptApproval[]) {
  return [...Map.groupBy(approvals, ({ action }) => action).values()];
}

export function approvalTitle(action: string, count: number) {
  return count > 1 ? `${action} ${count} times` : action;
}
