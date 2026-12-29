import type { PlanStep } from '@lab/protocol/plan';

import type { Attachment } from './attachments';
import { call, client } from './client';
import { conversationsQueryKey } from './conversations';
import type { ModelChoice } from './models';
import { useRefreshMutation } from './mutations';

export function useAnswer<T extends string>(
  id: number | undefined,
  callId: string
) {
  return useRefreshMutation(
    async (answer: T) => {
      await call(
        client.conversations[':id'].answers.$post({
          json: { answer, callId },
          param: { id: String(id ?? 0) },
        })
      );
    },
    { invalidate: [conversationsQueryKey] }
  );
}

export async function editPlan(
  id: number,
  change: { base: PlanStep[]; steps: PlanStep[] }
) {
  await call(
    client.conversations[':id'].plan.$put({
      json: change,
      param: { id: String(id) },
    })
  );
}

type Unsent = {
  attachments: Attachment[];
  content: string;
  requestId: string;
};

const unsent = new Map<number, Unsent>();

function unsentRequest(id: number, content: string, attachments: Attachment[]) {
  const last = unsent.get(id);

  if (
    last?.content === content &&
    last.attachments.length === attachments.length &&
    last.attachments.every(
      (attachment, index) => attachment === attachments[index]
    )
  ) {
    return last.requestId;
  }

  const requestId = crypto.randomUUID();

  unsent.set(id, { attachments, content, requestId });

  return requestId;
}

export async function sendMessage(
  id: number,
  content: string,
  attachments: Attachment[],
  steer: boolean
) {
  const requestId = unsentRequest(id, content, attachments);

  await call(
    client.conversations[':id'].messages.$post({
      param: { id: String(id) },
      json: { attachments, content, requestId, steer },
    })
  );

  unsent.delete(id);
}

export async function compactConversation(id: number) {
  await call(
    client.conversations[':id'].compact.$post({ param: { id: String(id) } })
  );
}

export async function readConversation(id: number) {
  await call(
    client.conversations[':id'].read.$post({ param: { id: String(id) } })
  );
}

export async function abortConversation(id: number) {
  const { withdrawn } = await call(
    client.conversations[':id'].abort.$post({ param: { id: String(id) } })
  );

  unsent.delete(id);

  return withdrawn;
}

export async function retryChat(id: number, model?: ModelChoice) {
  await call(
    client.conversations[':id'].retry.$post({
      json: { model },
      param: { id: String(id) },
    })
  );
}

export async function cancelSubmission(id: number, submission: number) {
  await call(
    client.conversations[':id'].submissions[':submissionId'].$delete({
      param: { id: String(id), submissionId: String(submission) },
    })
  );

  unsent.delete(id);
}
