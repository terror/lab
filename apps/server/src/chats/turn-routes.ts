import { BACKGROUND_CONTEXT } from '@earendil-works/chord/context';
import { assertNever } from '@lab/protocol/assert';
import { ANSWER_LENGTH } from '@lab/protocol/details';
import { modelSchema, planStepsSchema } from '@lab/protocol/schemas';
import { Hono } from 'hono';
import { HTTPException } from 'hono/http-exception';
import { z } from 'zod';

import { harness } from '../core/harness';
import { toSubmissionId } from '../core/ids';
import { workspaceOf } from '../core/workspaces';
import { rateLimit } from '../http/limits';
import { idParam, positiveId, validator } from '../http/validator';
import { chosenChange } from '../models/models';
import { ownedChat, readableChat } from '../transcript/gates';
import { requirePayer } from '../transcript/payer';
import { checkSpend } from '../usage/spend';
import { readChat } from './actions';
import { answerAsks } from './asks';
import { branchChat, branchSchema } from './branches';
import {
  DRAFT_BYTES,
  draftSchema,
  emptyMessage,
  nonEmpty,
  checkAttachments,
  checkWithdraw,
  stopAnswer,
  submitMessage,
} from './messages';
import { answeringModel } from './model';
import { changePlan } from './plan';
import { retryAnswer } from './retry';
import { requestTitle, startOnce } from './start';

const ANSWERS = 1_000;

const submissionParams = validator(
  'param',
  z.object({
    id: positiveId,
    submissionId: positiveId.transform(toSubmissionId),
  })
);

const message = validator(
  'json',
  draftSchema
    .extend({
      requestId: z.uuid().optional(),
      steer: z.boolean().default(false),
    })
    .refine(nonEmpty, emptyMessage),
  DRAFT_BYTES
);

const answered = z.object({
  answer: z.string().trim().min(1).max(ANSWER_LENGTH),
  callId: z.string().min(1).max(200),
});

const answering = validator(
  'json',
  z.union([
    z.object({ answers: z.array(answered).min(1).max(ANSWERS) }),
    answered.transform((answer) => ({ answers: [answer] })),
  ])
);

const planning = validator(
  'json',
  z.object({ base: planStepsSchema, steps: planStepsSchema })
);

const modelSelection = validator('json', modelSchema);

const retrying = validator('json', z.object({ model: modelSchema.optional() }));

const branching = validator(
  'json',
  branchSchema
    .and(z.object({ requestId: z.uuid().optional() }))
    .refine(
      (request) => request.kind !== 'side' || nonEmpty(request),
      emptyMessage
    ),
  DRAFT_BYTES
);

const turns = new Hono()
  .post(
    '/:id/messages',
    rateLimit('messages'),
    idParam,
    readableChat,
    message,
    async (c) => {
      const { conversation } = c.var;

      const { steer, ...draft } = c.req.valid('json');

      checkAttachments(
        await answeringModel(conversation.id),
        draft.attachments
      );

      const { id, name } = c.get('user');

      const submission = await submitMessage(
        conversation,
        {
          ...draft,
          writer: c.var.shared
            ? { id, kind: 'person', name }
            : { kind: 'owner' },
        },
        steer ? 'steer' : 'followUp'
      );

      return c.json({ id: submission.id }, 202);
    }
  )
  .post(
    '/:id/branches',
    rateLimit('messages'),
    idParam,
    ownedChat,
    branching,
    async (c) => {
      if (c.var.shared) {
        throw new HTTPException(409, {
          message: 'Messages in a shared chat can’t be changed',
        });
      }

      const request = c.req.valid('json');

      const { id: ownerId } = c.get('user');

      const id = await startOnce(
        ownerId,
        request.requestId,
        () =>
          branchChat(
            ownerId,
            c.var.conversation,
            c.var.projectId ?? undefined,
            request
          ),
        { sends: request.kind !== 'fork' }
      );

      return c.json({ id }, 201);
    }
  )
  .post(
    '/:id/retry',
    rateLimit('messages'),
    idParam,
    readableChat,
    retrying,
    async (c) => {
      await retryAnswer(
        c.get('user').id,
        c.var.conversation,
        c.req.valid('json').model
      );

      return c.body(null, 202);
    }
  )
  .delete(
    '/:id/submissions/:submissionId',
    submissionParams,
    readableChat,
    async (c) => {
      const { submissionId } = c.req.valid('param');

      const { conversation } = c.var;

      await checkWithdraw(c.get('user').id, conversation.id, submissionId);

      const result = await harness().abortSubmission(
        submissionId,
        BACKGROUND_CONTEXT,
        conversation.id
      );

      switch (result) {
        case 'aborted':
          return c.body(null, 204);
        case 'already_placed':
        case 'settled':
          throw new HTTPException(409, { message: 'Message was already sent' });
        case 'not_found':
          throw new HTTPException(404, { message: 'Message not found' });
        default:
          return assertNever(result);
      }
    }
  )
  .put('/:id/model', idParam, readableChat, modelSelection, async (c) => {
    const { conversation } = c.var;

    await conversation.configure(
      await chosenChange(
        await workspaceOf(conversation.id),
        c.req.valid('json')
      ),
      BACKGROUND_CONTEXT
    );

    return c.body(null, 204);
  })
  .post(
    '/:id/answers',
    rateLimit('messages'),
    idParam,
    readableChat,
    answering,
    async (c) => {
      await answerAsks(
        c.get('user'),
        c.var.conversation,
        c.req.valid('json').answers,
        c.var
      );

      return c.body(null, 204);
    }
  )
  .put('/:id/plan', idParam, ownedChat, planning, async (c) => {
    await changePlan(c.var.conversation, c.req.valid('json'));

    return c.body(null, 204);
  })
  .post(
    '/:id/compact',
    rateLimit('messages'),
    idParam,
    ownedChat,
    async (c) => {
      const { conversation } = c.var;

      await checkSpend(await requirePayer(conversation.id));

      await conversation.compact(undefined, BACKGROUND_CONTEXT);

      return c.body(null, 202);
    }
  )
  .post('/:id/read', idParam, readableChat, async (c) => {
    await readChat(c.get('user').id, c.var.conversation.id);

    return c.body(null, 204);
  })
  .post('/:id/abort', idParam, readableChat, async (c) => {
    const { conversation } = c.var;

    const withdrawn = await stopAnswer(c.get('user').id, conversation);

    await requestTitle(conversation);

    return c.json({ withdrawn });
  });

export default turns;
