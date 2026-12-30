import { type Context, awaitWithContext } from '@earendil-works/chord/context';
import {
  type DocumentWatch,
  type JsonObject,
  type ToolExecutionApi,
  type ToolExecutionResult,
  defineSignal,
} from '@earendil-works/pi-durable';
import { obj } from '@earendil-works/pi-schema';
import {
  APPROVED,
  type Approval,
  type ApprovalDetails,
  type ApprovalRequest,
  DENIED,
  type ScriptApproval,
} from '@lab/protocol/details';

import { conversationDoc } from './docs';
import { type FailureResult, text } from './results';

type Answers = {
  answers: Record<string, string>;
  asked?: Record<string, number>;
  requests?: Record<string, ApprovalRequest>;
};

export const QuestionsDoc = conversationDoc<Answers>('lab.questions', () => ({
  answers: {},
}));

function decisionOf(answer: string | undefined) {
  return answer === APPROVED ? APPROVED : DENIED;
}

export function scriptApprovals(
  { answers, requests = {} }: Readonly<Answers>,
  script: string
): ScriptApproval[] {
  return Object.entries(requests)
    .filter(([callId]) => callId.startsWith(`${script}/`))
    .toSorted(([left], [right]) =>
      left.localeCompare(right, 'en', { numeric: true })
    )
    .map(([callId, request]) => ({
      ...request,
      callId,
      ...(answers[callId] !== undefined && {
        decision: decisionOf(answers[callId]),
      }),
    }));
}

export const ANSWER_KEY = 'answer';

export const AnswerSignal = defineSignal({
  name: 'lab.answer',
  schema: obj({}),
  version: 1,
});

function answerFor(watch: DocumentWatch<Answers>, callId: string) {
  return new Promise<string>((resolve) => {
    const existing = watch.value.answers[callId];

    if (existing !== undefined) {
      resolve(existing);
      return;
    }

    watch.start(async (call) => {
      const answer =
        call.kind === 'value' ? call.value.answers[callId] : undefined;

      if (answer !== undefined) {
        resolve(answer);
      }
    });
  });
}

function registerAsk(
  api: ToolExecutionApi,
  context: Context,
  request?: ApprovalRequest
) {
  return api.commit(async (tx) => {
    const doc = await tx.doc(QuestionsDoc, api.conversationId);

    const asked = doc.asked?.[api.callId];

    if (asked !== undefined && asked !== api.taskId) {
      delete doc.answers[api.callId];
    }

    doc.asked ??= {};
    doc.asked[api.callId] = api.taskId;

    if (request && api.callId.includes('/')) {
      doc.requests ??= {};
      doc.requests[api.callId] = request;
    }

    return doc.answers[api.callId];
  }, context);
}

export async function waitForAnswer(
  api: ToolExecutionApi,
  context: Context,
  details: JsonObject
): Promise<string | undefined> {
  await registerAsk(api, context);

  await api.details(details, context);

  const watch = await api.watchDoc(QuestionsDoc, api.conversationId, context);

  if (!watch) {
    return undefined;
  }

  try {
    return await awaitWithContext(answerFor(watch, api.callId), context);
  } finally {
    await watch.stop();
  }
}

async function decide(
  api: ToolExecutionApi,
  context: Context,
  request: ApprovalRequest,
  answer: string | undefined
) {
  const approval: Approval = {
    ...request,
    decision: decisionOf(answer),
  };

  await api.details({ approval }, context);

  return approval;
}

export async function requestApproval(
  api: ToolExecutionApi,
  context: Context,
  request: ApprovalRequest
) {
  const answer = await waitForAnswer(api, context, { approval: request });

  return decide(api, context, request, answer);
}

export async function pauseForApproval(
  api: ToolExecutionApi,
  context: Context,
  request: ApprovalRequest
) {
  const answer = await registerAsk(api, context, request);

  if (answer !== undefined) {
    return decide(api, context, request, answer);
  }

  await api.details({ approval: request }, context);

  return {
    kind: 'sleep' as const,
    signals: [AnswerSignal.key(ANSWER_KEY)],
  };
}

export async function whenApproved<T extends JsonObject>(
  asked: Approval | Promise<Approval | undefined>,
  declined: string,
  run: (
    approval: Approval | undefined
  ) => Promise<FailureResult | ToolExecutionResult<T>>
): Promise<FailureResult | ToolExecutionResult<ApprovalDetails | T>> {
  const approval = await asked;

  if (approval && approval.decision !== APPROVED) {
    return { details: { approval }, output: text(declined) };
  }

  const result = await run(approval);

  if (!approval) {
    return result;
  }

  return { ...result, details: { ...result.details, approval } };
}
