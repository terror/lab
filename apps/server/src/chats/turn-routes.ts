import { BACKGROUND_CONTEXT } from '@earendil-works/chord/context';
import { assertNever } from '@lab/protocol/assert';
import { ANSWER_LENGTH } from '@lab/protocol/details';
import {
  attachmentSchema,
  modelSchema,
  planStepsSchema,
  thinkingLevelSchema,
} from '@lab/protocol/schemas';
import { Hono } from 'hono';
import { HTTPException } from 'hono/http-exception';
import { z } from 'zod';

import { harness } from '../core/harness';
import { toSubmissionId } from '../core/ids';
import { commands } from '../http/command';
import { rateLimit } from '../http/limits';
import { positiveId, validator } from '../http/validator';
import { modelText } from '../models/key';
import { chosenChange } from '../models/models';
import { ownedChat, readableChat } from '../transcript/gates';
import { requirePayer } from '../transcript/payer';
import { checkSpend } from '../usage/spend';
import { answerAsks, asksIn } from './asks';
import { branchChat, branchSchema } from './branches';
import { readChat, setUnread } from './changes';
import { chatParam, chatTakes } from './chat-param';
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
import { answeringModel, changeModel } from './model';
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

const reply = validator(
  'json',
  z.object({
    answer: answered.shape.answer.describe('What to answer'),
  })
);

const question = commands(
  'See what Lab asks in a chat',
  z.object({
    asks: z.array(
      z.discriminatedUnion('kind', [
        z.object({
          action: z.string(),
          kind: z.literal('approval'),
          summary: z.array(z.string()),
        }),
        z.object({ kind: z.literal('location') }),
        z.object({
          kind: z.literal('question'),
          options: z.array(z.string()),
          question: z.string(),
        }),
      ])
    ),
  }),
  {
    about: 'See what Lab asks you in a chat',
    name: 'chat_question',
    show: ({ asks }, { id }) =>
      asks
        .map((asked) => {
          switch (asked.kind) {
            case 'approval':
              return [
                `Lab needs your approval: ${asked.action}`,
                ...asked.summary,
                'Open the chat in Lab to approve or decline it',
              ].join('\n');
            case 'location':
              return 'Lab asks where you are. Open the chat in Lab to answer';
            case 'question':
              return [
                asked.question,
                ...asked.options.map((option) => `- ${option}`),
              ].join('\n');
            default:
              return assertNever(asked);
          }
        })
        .join('\n\n') || `Lab isn’t asking anything in chat ${id}`,
    takes: chatTakes,
  }
);

const questionAnswer = commands('Answer Lab’s question', z.undefined(), {
  about: 'Answer what Lab asks you in a chat',
  name: 'chat_answer',
  show: (_, { id }) => `Answered in chat ${id}`,
  takes: { ...chatTakes, answer: 'answer' },
});

const planning = validator(
  'json',
  z.object({ base: planStepsSchema, steps: planStepsSchema })
);

const modelSelection = validator('json', modelSchema);

const modelChoice = validator(
  'json',
  z
    .object({
      model: modelText.optional(),
      thinkingLevel: thinkingLevelSchema
        .describe('off, minimal, low, medium, high, xhigh or max')
        .optional(),
    })
    .refine(
      ({ model, thinkingLevel }) => model || thinkingLevel,
      'Choose a model or how much Lab thinks'
    )
);

const modelChanging = commands(
  'Change a chat’s model or how much it thinks',
  z.object({ level: z.string().nullable(), model: z.string() }),
  {
    about: 'Choose the model a chat uses',
    name: 'chat_model',
    show: ({ level, model }, { id }) =>
      `Chat ${id} now uses ${model}${level ? `, with thinking ${level}` : ''}`,
    takes: { ...chatTakes, model: 'model' },
  },
  {
    about: 'Choose how much Lab thinks in a chat',
    name: 'chat_think',
    show: ({ level, model }, { id }) =>
      `Thinking in chat ${id} is now ${level}, with ${model}`,
    takes: { ...chatTakes, thinkingLevel: 'level' },
  }
);

const chatForking = commands(
  'Go on from a message in a new chat',
  z.object({ id: z.number() }),
  {
    about: 'Copy a chat into a new one, to go another way from here',
    name: 'chat_fork',
    set: { kind: 'fork' },
    show: (copy, { id }) => `Copied chat ${id} into the new chat ${copy.id}`,
    takes: chatTakes,
  }
);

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

const answerRetry = commands('Try an answer that failed again', z.undefined(), {
  about: 'Try again after an answer failed',
  name: 'chat_retry',
  show: (_, { id }) => `Trying again. Run \`lab chats read ${id}\` to see it.`,
  takes: chatTakes,
});

const answerStop = commands(
  'Stop the answer',
  z.object({
    withdrawn: z.array(
      z.object({ attachments: z.array(attachmentSchema), content: z.string() })
    ),
  }),
  {
    about: 'Stop Lab while it answers',
    name: 'chat_stop',
    show: ({ withdrawn }, { id }) =>
      [
        `Stopped chat ${id}`,
        ...withdrawn.map(({ content }) => `Not sent: ${content}`),
      ].join('\n\n'),
    takes: chatTakes,
  }
);

const compaction = commands('Shorten what Lab reads', z.undefined(), {
  about: 'Sum up a long chat, so Lab has less to read',
  name: 'chat_compact',
  show: (_, { id }) => `Lab sums up chat ${id} if it’s long enough`,
  takes: chatTakes,
});

const turns = new Hono()
  .post(
    '/:id/messages',
    rateLimit('messages'),
    chatParam,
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
    chatForking,
    rateLimit('messages'),
    chatParam,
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
    answerRetry,
    rateLimit('messages'),
    chatParam,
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
  .patch(
    '/:id/model',
    modelChanging,
    chatParam,
    readableChat,
    modelChoice,
    async (c) =>
      c.json(await changeModel(c.var.conversation, c.req.valid('json')))
  )
  .put('/:id/model', chatParam, readableChat, modelSelection, async (c) => {
    const { conversation } = c.var;

    await conversation.configure(
      await chosenChange(c.req.valid('json')),
      BACKGROUND_CONTEXT
    );

    return c.body(null, 204);
  })
  .get('/:id/answers', question, chatParam, readableChat, async (c) =>
    c.json({ asks: await asksIn(c.var.conversation.id) })
  )
  .patch(
    '/:id/answers',
    questionAnswer,
    rateLimit('messages'),
    chatParam,
    readableChat,
    reply,
    async (c) => {
      if (c.var.shared) {
        throw new HTTPException(409, {
          message: 'Others can answer in this chat too, so open it in Lab',
        });
      }

      const asks = await asksIn(c.var.conversation.id);

      const asked = asks.find(({ kind }) => kind === 'question');

      if (!asked) {
        throw new HTTPException(409, {
          message:
            asks.length > 0
              ? 'Open the chat in Lab to answer this'
              : 'Lab isn’t asking anything in this chat',
        });
      }

      await answerAsks(
        c.get('user'),
        c.var.conversation,
        [{ answer: c.req.valid('json').answer, callId: asked.callId }],
        c.var
      );

      return c.body(null, 204);
    }
  )
  .post(
    '/:id/answers',
    rateLimit('messages'),
    chatParam,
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
  .put('/:id/plan', chatParam, ownedChat, planning, async (c) => {
    await changePlan(c.var.conversation, c.req.valid('json'));

    return c.body(null, 204);
  })
  .post(
    '/:id/compact',
    compaction,
    rateLimit('messages'),
    chatParam,
    ownedChat,
    async (c) => {
      const { conversation } = c.var;

      await checkSpend(await requirePayer(conversation.id));

      await conversation.compact(undefined, BACKGROUND_CONTEXT);

      return c.body(null, 202);
    }
  )
  .post('/:id/read', chatParam, readableChat, async (c) => {
    await readChat(c.get('user').id, c.var.conversation.id);

    return c.body(null, 204);
  })
  .post('/:id/unread', chatParam, readableChat, async (c) => {
    await setUnread(c.get('user').id, c.var.conversation.id);

    return c.body(null, 204);
  })
  .post('/:id/abort', answerStop, chatParam, readableChat, async (c) => {
    const { conversation } = c.var;

    const withdrawn = await stopAnswer(c.get('user').id, conversation);

    await requestTitle(conversation);

    return c.json({ withdrawn });
  });

export default turns;
