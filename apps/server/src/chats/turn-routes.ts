import { BACKGROUND_CONTEXT } from '@earendil-works/chord/context';
import { AgentDoc } from '@earendil-works/pi-durable';
import { titleChat } from '@lab/harness';
import { assertNever } from '@lab/protocol/assert';
import { ANSWER_LENGTH } from '@lab/protocol/details';
import { modelSchema, planStepsSchema } from '@lab/protocol/schemas';
import { Hono } from 'hono';
import { HTTPException } from 'hono/http-exception';
import { z } from 'zod';

import { harness } from '../core/harness';
import { toSubmissionId } from '../core/ids';
import { registry } from '../core/registry';
import { rateLimit } from '../http/limits';
import { idParam, positiveId, validator } from '../http/validator';
import { findModel, modelChange, models } from '../models/models';
import { checkSpend } from '../usage/spend';
import { ownedChat, readChat, readableChat } from './actions';
import { answerAsk } from './asks';
import { branchChat, branchSchema } from './branches';
import {
  DRAFT_BYTES,
  MESSAGE_BYTES,
  draftSchema,
  emptyMessage,
  nonEmpty,
  checkAttachments,
  checkWithdraw,
  stopAnswer,
  submitMessage,
} from './messages';
import { changePlan } from './plan';
import { retryAnswer } from './retry';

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
    .extend({ steer: z.boolean().default(false) })
    .refine(nonEmpty, emptyMessage),
  DRAFT_BYTES
);

const answering = validator(
  'json',
  z.object({
    answer: z.string().trim().min(1).max(ANSWER_LENGTH),
    callId: z.string().min(1).max(200),
  })
);

const planning = validator('json', z.object({ steps: planStepsSchema }));

const modelSelection = validator('json', modelSchema);

const retrying = validator('json', z.object({ model: modelSchema.optional() }));

const branching = validator('json', branchSchema, MESSAGE_BYTES);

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

      const agent = await harness().snapshot(
        AgentDoc,
        conversation.id,
        BACKGROUND_CONTEXT
      );

      checkAttachments(
        agent?.model &&
          models.getModel(agent.model.provider, agent.model.modelId),
        draft.attachments
      );

      const { id, name } = c.get('user');

      const submission = await submitMessage(
        conversation,
        { ...draft, author: c.var.shared ? { id, name } : undefined },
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

      const id = await branchChat(
        c.get('user').id,
        c.var.conversation,
        c.var.projectId ?? undefined,
        c.req.valid('json')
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

    const { id, provider, thinkingLevel } = c.req.valid('json');

    await conversation.configure(
      modelChange(await findModel(provider, id), thinkingLevel),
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
      await answerAsk(
        c.get('user'),
        c.var.conversation,
        c.req.valid('json'),
        c.var
      );

      return c.body(null, 204);
    }
  )
  .put('/:id/plan', idParam, ownedChat, planning, async (c) => {
    await changePlan(c.var.conversation, c.req.valid('json').steps);

    return c.body(null, 204);
  })
  .post(
    '/:id/compact',
    rateLimit('messages'),
    idParam,
    ownedChat,
    async (c) => {
      await checkSpend(c.get('user').id);

      const { conversation } = c.var;

      await conversation.compact(undefined, BACKGROUND_CONTEXT);

      return c.body(null, 202);
    }
  )
  .post('/:id/read', idParam, readableChat, async (c) => {
    const changed = await readChat(c.get('user').id, c.var.conversation.id);

    return c.json({ changed });
  })
  .post('/:id/abort', idParam, readableChat, async (c) => {
    const { conversation } = c.var;

    const withdrawn = await stopAnswer(c.get('user').id, conversation);

    await titleChat(conversation, registry, BACKGROUND_CONTEXT);

    return c.json({ withdrawn });
  });

export default turns;
