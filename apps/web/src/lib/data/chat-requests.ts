import type { Approval } from '@lab/protocol/details';
import type { PlanStep } from '@lab/protocol/plan';

import type { Attachment } from './attachments';
import { call, client } from './client';
import { chatKeys } from './conversations';
import type { ModelChoice } from './models';
import { useOneAtATime, useRefreshMutation } from './mutations';

export function useAnswer<T extends string>(id: number, callId: string) {
  return useOneAtATime(
    useRefreshMutation(
      async (answer: T) => {
        await call(
          client.conversations[':id'].answers.$post({
            json: { answer, callId },
            param: { id: String(id) },
          })
        );
      },
      { invalidate: [chatKeys.all] }
    )
  );
}

type Decided = {
  answer: NonNullable<Approval['decision']>;
  callId: string;
};

export function useDecisions(id: number) {
  return useRefreshMutation(
    async (answers: Decided[]) => {
      await call(
        client.conversations[':id'].answers.$post({
          json: { answers },
          param: { id: String(id) },
        })
      );
    },
    { invalidate: [chatKeys.all] }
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

const unsent = new Map<number | string, Unsent>();

function unsentRequest(
  key: number | string,
  content: string,
  attachments: Attachment[]
) {
  const last = unsent.get(key);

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

  unsent.set(key, { attachments, content, requestId });

  return requestId;
}

export function forgetRequest(key: number | string) {
  unsent.delete(key);
}

export async function sendOnce<T>(
  key: number | string,
  content: string,
  attachments: Attachment[],
  send: (requestId: string) => Promise<T>
) {
  const sent = await send(unsentRequest(key, content, attachments));

  forgetRequest(key);

  return sent;
}

export async function sendMessage(
  id: number,
  content: string,
  attachments: Attachment[],
  steer: boolean
) {
  await sendOnce(id, content, attachments, (requestId) =>
    call(
      client.conversations[':id'].messages.$post({
        param: { id: String(id) },
        json: { attachments, content, requestId, steer },
      })
    )
  );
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

export async function unreadConversation(id: number) {
  await call(
    client.conversations[':id'].unread.$post({ param: { id: String(id) } })
  );
}

export async function abortConversation(id: number) {
  const { withdrawn } = await call(
    client.conversations[':id'].abort.$post({ param: { id: String(id) } })
  );

  forgetRequest(id);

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

  forgetRequest(id);
}
