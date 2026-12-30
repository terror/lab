import { expect, test } from 'bun:test';

import { EMPTY_ANSWER, SMALL_CONTEXT, failureEnding } from './failure';

function endings(...details: string[]) {
  return details.map((detail) =>
    failureEnding({ detail, reason: 'model_error' })
  );
}

test('a model error says what went wrong when the provider does', () => {
  expect({
    busy: endings(
      '429: {"message":"foo"}',
      '402: {"metadata":{"limit_source":"openrouter_in_flight_budget"}}'
    ),
    key: endings(
      'OpenAI API error (401): {"message":"foo"}',
      '{"error":{"code":400,"message":"API key not valid."}}'
    ),
    empty: endings(EMPTY_ANSWER),
    limit: endings('403: {"metadata":{"limit_source":"openrouter_key_limit"}}'),
    low: endings(
      '402: {"metadata":{"limit_source":"openrouter_credits"}}',
      '429: {"code":"insufficient_quota"}'
    ),
    missing: endings(
      '404: {"message":"foo"}',
      '{"error":{"code":404,"message":"foo"}}'
    ),
    other: endings('500: {"code":404}', 'foo 404'),
    small: endings(SMALL_CONTEXT),
    stopped: failureEnding({ detail: '404', reason: 'aborted' }),
  }).toEqual({
    busy: ['busy_provider', 'busy_provider'],
    key: ['rejected_key', 'rejected_key'],
    empty: ['no_answer'],
    limit: ['provider_limit'],
    low: ['low_balance', 'low_balance'],
    missing: ['missing_model', 'missing_model'],
    other: ['model_error', 'model_error'],
    small: ['small_context'],
    stopped: 'aborted',
  });
});
