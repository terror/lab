import {
  type ScriptApproval,
  readApproval,
  readDetails,
} from '@lab/protocol/details';
import { awaitsUser } from '@lab/protocol/tools';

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

export function waitsOnYou(
  call: { callId: string; name: string },
  details: unknown
) {
  return (
    awaitsUser(call.name, details) ||
    undecided(approvalsOf(call, details)).length > 0
  );
}

export function approvalGroups(approvals: readonly ScriptApproval[]) {
  return [...Map.groupBy(approvals, ({ action }) => action).values()];
}

export function approvalTitle(action: string, count: number) {
  return count > 1 ? `${action} ${count} times` : action;
}
