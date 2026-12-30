import type { RunFailureReason } from '@earendil-works/pi-durable';

export type ModelFailure =
  | 'busy_provider'
  | 'low_balance'
  | 'missing_model'
  | 'no_answer'
  | 'provider_limit'
  | 'rejected_key'
  | 'small_context';

export const EMPTY_ANSWER =
  'The model stopped without an answer or a tool call';

export const SMALL_CONTEXT =
  'The server gives this model less room than Lab needs';

const signs: readonly (readonly [RegExp, ModelFailure])[] = [
  [/openrouter_in_flight_budget/, 'busy_provider'],
  [
    /openrouter_(?:guardrail_budget|key_limit|workspace_budget)/,
    'provider_limit',
  ],
  [/credit balance is too low|insufficient_quota/, 'low_balance'],
  [/API key not valid/, 'rejected_key'],
  [new RegExp(EMPTY_ANSWER), 'no_answer'],
  [new RegExp(SMALL_CONTEXT), 'small_context'],
];

const statuses = new Map<string | undefined, ModelFailure>([
  ['401', 'rejected_key'],
  ['402', 'low_balance'],
  ['404', 'missing_model'],
  ['429', 'busy_provider'],
  ['529', 'busy_provider'],
]);

const STATUS = /^(?:[^:{]* \()?(\d{3})\b|^\{.*?"code":\s*(\d{3})\b/s;

function modelFailure(error: string) {
  const sign = signs.find(([pattern]) => pattern.test(error));

  if (sign) {
    return sign[1];
  }

  const [, leading, code] = STATUS.exec(error) ?? [];

  return statuses.get(leading ?? code);
}

export function failureEnding<Reason extends string = RunFailureReason>({
  detail,
  reason,
}: {
  detail?: unknown;
  reason: Reason;
}): ModelFailure | Reason {
  return reason === 'model_error' && typeof detail === 'string'
    ? (modelFailure(detail) ?? reason)
    : reason;
}
