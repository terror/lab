import type { Context } from '@earendil-works/chord/context';
import type { ToolExecutionApi } from '@earendil-works/pi-durable';
import {
  type Mac,
  begin,
  caught,
  errorMessage,
  failure,
  requestApproval,
  whenApproved,
} from '@lab/harness';
import type { ApprovalRequest } from '@lab/protocol/details';

import { requireOwner } from '../core/records';
import { chosenMac } from './chat-computer';
import type { Chosen } from './parameters';

const PREVIEW_LENGTH = 10_000;

export function previewed(value: string) {
  const left = value.length - PREVIEW_LENGTH;

  return left > 0
    ? `${value.slice(0, PREVIEW_LENGTH)}\n\n${left} more characters`
    : value;
}

type Changed = { durationMs?: number; exitCode?: number; path?: string };

export async function changing<T extends Changed>(
  api: ToolExecutionApi,
  context: Context,
  { computer }: Chosen,
  request: (mac: Mac) => ApprovalRequest,
  run: () => ReturnType<typeof caught<T>>,
  check: () => Promise<string | undefined> = async () => undefined
) {
  const start = () =>
    caught<T>(async () => {
      await begin(api, context);

      return run();
    });

  const ownerId = await requireOwner(api.conversationId);

  const chosen = await chosenMac(ownerId, computer).then(
    (mac) => ({ mac }),
    (error: unknown) => ({ problem: errorMessage(error) })
  );

  if ('problem' in chosen) {
    return failure(chosen.problem);
  }

  const { mac } = chosen;

  if (!mac?.ask) {
    return start();
  }

  if (api.callId.includes('/')) {
    return failure(
      'The user approves each change to their Mac first, which a script cannot ask for. Call this tool directly instead.'
    );
  }

  const problem = await check().catch(errorMessage);

  if (problem !== undefined) {
    return failure(problem);
  }

  return whenApproved(
    requestApproval(api, context, request(mac)),
    'The user declined this. Ask what they want instead.',
    start
  );
}
