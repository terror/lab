import type { LiveState } from '@earendil-works/pi-durable';
import { type LiveCall, asksUser, liveCalls } from '@lab/protocol/activity';
import {
  ANSWER_LENGTH,
  type Approval,
  readApproval,
  readDetails,
} from '@lab/protocol/details';
import { asksLab } from '@lab/protocol/mentions';

type Request = Pick<Approval, 'summary'> & { callId: string };

export type Ask =
  | {
      action: string;
      callId: string;
      kind: 'approval';
      requests: Request[];
      tool?: Approval['tool'];
    }
  | { callId: string; kind: 'location' }
  | { callId: string; kind: 'question'; options: string[]; question: string };

function askOf({ callId, details, name }: LiveCall): Ask | undefined {
  if (name === 'location_ask') {
    return { callId, kind: 'location' };
  }

  const approval = readApproval(details);

  if (approval) {
    const { action, summary, tool } = approval;

    return {
      action,
      callId,
      kind: 'approval',
      requests: [{ callId, summary }],
      tool,
    };
  }

  const asked = readDetails('ask_user', details);

  return (
    asked && {
      callId,
      kind: 'question',
      options: asked.options,
      question: asked.question,
    }
  );
}

export function answerHint(ask: Ask | undefined) {
  if (ask?.kind === 'location') {
    return 'Type an address…';
  }

  if (ask?.kind !== 'question') {
    return undefined;
  }

  return ask.options.length > 0 ? 'Something else…' : 'Answer Lab’s question…';
}

export function typedAnswer(
  ask: Ask | undefined,
  content: string,
  shared: boolean
) {
  return ask !== undefined &&
    ask.kind !== 'approval' &&
    content.length <= ANSWER_LENGTH &&
    (!shared || asksLab(content))
    ? { answer: content, callId: ask.callId }
    : undefined;
}

export function pendingAsk(live: LiveState | undefined): Ask | undefined {
  const [first, ...others] = liveCalls(live)
    .filter(asksUser)
    .flatMap((call) => askOf(call) ?? []);

  if (first?.kind !== 'approval') {
    return first;
  }

  const requests = others.flatMap((other) =>
    other.kind === 'approval' && other.action === first.action
      ? other.requests
      : []
  );

  return { ...first, requests: [...first.requests, ...requests] };
}
