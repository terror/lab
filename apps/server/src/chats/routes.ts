import { BACKGROUND_CONTEXT } from '@earendil-works/chord/context';
import {
  AgentDoc,
  type Conversation,
  ConversationBusy,
  configure,
} from '@earendil-works/pi-durable';
import {
  DENIED,
  QuestionsDoc,
  TitleDoc,
  editPlan,
  titleChat,
} from '@lab/harness';
import { Hono } from 'hono';
import { HTTPException } from 'hono/http-exception';
import { z } from 'zod';

import { requireUser } from '../account/auth';
import { listPins } from '../artifacts/pins';
import artifacts from '../artifacts/routes';
import { assertNever } from '../assert';
import { harness } from '../core/harness';
import { toEntryId, toSubmissionId } from '../core/ids';
import { registry } from '../core/registry';
import { fileHeaders } from '../files/headers';
import { found } from '../http/found';
import { rateLimit } from '../http/limits';
import { idParam, positiveId, searchText, validator } from '../http/validator';
import { ANSWER_LENGTH, CHAT_TITLE_LENGTH } from '../lengths';
import { defaultModel, findModel, modelChange, models } from '../models/models';
import { moveChat } from '../projects/service';
import { modelSchema, planStepsSchema, thinkingLevelSchema } from '../schemas';
import { moveToTrash } from '../trash/service';
import { checkSpend } from '../usage/spend';
import {
  createChat,
  markUnread,
  ownedChat,
  ownedSubagent,
  pinChat,
  readChat,
  readableChat,
  renameChat,
} from './actions';
import { branchChat, branchSchema, chatForks, newestEntry } from './branches';
import { openingView, streamEvents } from './event-streams';
import { flushHistory } from './history';
import { imageAt, stripImages } from './images';
import {
  awaited,
  listConversations,
  listSchema,
  listShared,
  listUnread,
  running,
} from './listing';
import { findMessages } from './message-search';
import {
  DRAFT_BYTES,
  MESSAGE_BYTES,
  draftSchema,
  emptyMessage,
  nonEmpty,
  checkAttachments,
  stopAnswer,
  submitMessage,
} from './messages';
import {
  chatPeople,
  checkPeople,
  leaveChat,
  setPeople,
  workspacePeople,
} from './sharing';

const imageParams = validator(
  'param',
  z.object({
    entryId: positiveId.transform(toEntryId),
    id: positiveId,
    index: z.coerce.number().int().min(0),
  })
);

const subagentParams = validator(
  'param',
  z.object({
    agentId: positiveId,
    id: positiveId,
  })
);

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

const PEOPLE_LIMIT = 50;

const peopleSchema = z.array(z.string().min(1).max(100)).max(PEOPLE_LIMIT);

const sharing = validator('json', z.object({ people: peopleSchema }));

const creation = validator(
  'json',
  draftSchema
    .extend({
      model: z
        .object({ id: z.string().min(1), provider: z.string().min(1) })
        .optional(),
      people: peopleSchema.min(1).optional(),
      projectId: z.number().int().positive().optional(),
      thinkingLevel: thinkingLevelSchema.optional(),
    })
    .refine(nonEmpty, emptyMessage)
    .refine(({ people, projectId }) => !people || projectId === undefined, {
      message: 'A shared chat can’t start in a project',
    }),
  DRAFT_BYTES
);

const entriesSchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(50),
  maxEntryId: positiveId.transform(toEntryId).optional(),
  minEntryId: positiveId.transform(toEntryId).optional(),
  order: z.enum(['ascending', 'descending']).optional(),
});

const entriesQuery = validator('query', entriesSchema);

const findQuery = validator('query', z.object({ q: searchText }));

const listQuery = validator('query', listSchema);

const STALE_ANSWER = 'This is no longer waiting for an answer.';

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

const update = validator(
  'json',
  z
    .object({
      pinned: z.boolean().optional(),
      projectId: z.number().int().positive().nullable().optional(),
      title: z.string().trim().min(1).max(CHAT_TITLE_LENGTH).optional(),
    })
    .refine(
      (value) => Object.values(value).some((field) => field !== undefined),
      {
        message: 'Nothing to update',
      }
    )
);

async function entryPage(
  conversation: Conversation,
  { limit, maxEntryId, minEntryId, order }: z.infer<typeof entriesSchema>
) {
  const page = await conversation.entries(
    {
      maxEntryId,
      minEntryId,
      order,
    },
    limit,
    undefined,
    BACKGROUND_CONTEXT
  );

  return { items: page.items.map(stripImages), next: page.next };
}

const conversations = new Hono()
  .use(requireUser)
  .get('/', listQuery, async (c) =>
    c.json(await listConversations(c.get('user'), c.req.valid('query')))
  )
  .get('/unread', async (c) => c.json(await listUnread(c.get('user'))))
  .get('/people', async (c) => {
    const people = await workspacePeople();

    return c.json({
      people: people.filter(({ id }) => id !== c.get('user').id),
    });
  })
  .get('/shared', async (c) =>
    c.json({ chats: await listShared(c.get('user').id) })
  )
  .get('/pins', async (c) => c.json({ pins: await listPins(c.get('user').id) }))
  .post('/', rateLimit('messages'), creation, async (c) => {
    const user = c.get('user');
    const {
      attachments,
      content: text,
      model,
      people,
      projectId,
      thinkingLevel,
    } = c.req.valid('json');

    const chosen = model
      ? { model: await findModel(model.provider, model.id), thinkingLevel }
      : await defaultModel();

    if (!chosen) {
      throw new HTTPException(400, {
        message: 'Add a provider in settings to start chatting',
      });
    }

    checkAttachments(chosen.model, attachments);

    if (people) {
      await checkPeople(user.id, people);
    }

    const id = await createChat(user.id, {
      change: modelChange(chosen.model, thinkingLevel ?? chosen.thinkingLevel),
      draft: { attachments, content: text },
      people,
      projectId,
    });

    return c.json({ id }, 201);
  })
  .get('/:id', idParam, readableChat, async (c) => {
    const { conversation, ownerId, shared } = c.var;

    const owned = ownerId === c.get('user').id;

    const doc = await harness().snapshot(
      TitleDoc,
      conversation.id,
      BACKGROUND_CONTEXT
    );

    const busy = await running();

    return c.json({
      forks: await chatForks(c.get('user').id, conversation.id),
      id: conversation.id,
      owned,
      pinned: owned && c.var.pinned,
      projectId: owned ? c.var.projectId : null,
      running: busy.has(conversation.id),
      shared: shared ? await chatPeople(ownerId, conversation.id) : null,
      title: doc?.title ?? null,
    });
  })
  .get('/:id/view', idParam, readableChat, async (c) =>
    c.json(await openingView(c.var.conversation))
  )
  .get('/:id/entries', idParam, readableChat, entriesQuery, async (c) =>
    c.json(await entryPage(c.var.conversation, c.req.valid('query')))
  )
  .get('/:id/matches', idParam, readableChat, findQuery, async (c) => {
    await flushHistory();

    return c.json(
      await findMessages(c.var.conversation.id, c.req.valid('query').q)
    );
  })
  .get(
    '/:id/subagents/:agentId/entries',
    subagentParams,
    readableChat,
    ownedSubagent,
    entriesQuery,
    async (c) => c.json(await entryPage(c.var.subagent, c.req.valid('query')))
  )
  .get(
    '/:id/entries/:entryId/images/:index',
    imageParams,
    readableChat,
    async (c) => {
      const { entryId, index } = c.req.valid('param');

      const entry = await newestEntry(c.var.conversation, {
        maxEntryId: entryId,
        minEntryId: entryId,
      });

      const image = found(imageAt(entry, index), 'Image not found');

      return c.body(
        Buffer.from(image.data, 'base64'),
        200,
        fileHeaders(image.mimeType)
      );
    }
  )
  .get('/:id/events', idParam, readableChat, async (c) =>
    streamEvents(c, c.var.conversation, {
      chatId: c.var.conversation.id,
      plans: true,
      userId: c.get('user').id,
    })
  )
  .get(
    '/:id/subagents/:agentId/events',
    subagentParams,
    readableChat,
    ownedSubagent,
    async (c) =>
      streamEvents(c, c.var.subagent, {
        chatId: c.var.conversation.id,
        plans: false,
        userId: c.get('user').id,
      })
  )
  .post(
    '/:id/messages',
    rateLimit('messages'),
    idParam,
    ownedChat,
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

      const submission = await submitMessage(
        conversation,
        draft,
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
    ownedChat,
    retrying,
    async (c) => {
      const { conversation } = c.var;

      const { model } = c.req.valid('json');

      await checkSpend(c.get('user').id);

      const change = model
        ? modelChange(
            await findModel(model.provider, model.id),
            model.thinkingLevel
          )
        : {};

      try {
        await conversation.commit(async (tx) => {
          await configure(tx, conversation.id, change);
          await conversation.submit(tx, { type: 'continue' });
        }, BACKGROUND_CONTEXT);
      } catch (error) {
        if (error instanceof ConversationBusy) {
          throw new HTTPException(409, {
            message: 'Lab is already answering',
          });
        }

        throw error;
      }

      await markUnread(conversation.id);

      return c.body(null, 202);
    }
  )
  .delete(
    '/:id/submissions/:submissionId',
    submissionParams,
    ownedChat,
    async (c) => {
      const { submissionId } = c.req.valid('param');

      const { conversation } = c.var;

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
  .put('/:id/model', idParam, ownedChat, modelSelection, async (c) => {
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
    ownedChat,
    answering,
    async (c) => {
      const { conversation } = c.var;

      const { answer, callId } = c.req.valid('json');

      if (!(await awaited(conversation.id, callId))) {
        throw new HTTPException(409, { message: STALE_ANSWER });
      }

      if (answer !== DENIED) {
        await checkSpend(c.get('user').id);
      }

      const settled = await conversation.commit(async (tx) => {
        const doc = await tx.doc(QuestionsDoc, conversation.id);

        doc.answers[callId] ??= answer;

        return doc.answers[callId];
      }, BACKGROUND_CONTEXT);

      if (settled !== answer) {
        throw new HTTPException(409, { message: STALE_ANSWER });
      }

      return c.body(null, 204);
    }
  )
  .put('/:id/plan', idParam, ownedChat, planning, async (c) => {
    const { conversation } = c.var;

    const { steps } = c.req.valid('json');

    found(
      await conversation.commit(
        (tx) => editPlan(tx, conversation.id, steps),
        BACKGROUND_CONTEXT
      ),
      'Plan not found'
    );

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
    await readChat(c.get('user').id, c.var.conversation.id);

    return c.body(null, 204);
  })
  .post('/:id/abort', idParam, ownedChat, async (c) => {
    const { conversation } = c.var;

    const withdrawn = await stopAnswer(conversation);

    await titleChat(conversation, registry, BACKGROUND_CONTEXT);

    return c.json({ withdrawn });
  })
  .put('/:id/people', idParam, ownedChat, sharing, async (c) => {
    found(c.var.shared || undefined, 'This chat isn’t shared');

    await setPeople(
      c.get('user').id,
      c.var.conversation.id,
      c.req.valid('json').people
    );

    return c.body(null, 204);
  })
  .post('/:id/leave', idParam, readableChat, async (c) => {
    found(
      (await leaveChat(c.get('user').id, c.var.conversation.id)) || undefined,
      'You can’t leave your own chat'
    );

    return c.body(null, 204);
  })
  .route('/:id/artifacts', artifacts)
  .patch('/:id', idParam, ownedChat, update, async (c) => {
    const { conversation } = c.var;

    const { pinned, projectId, title } = c.req.valid('json');

    if (
      projectId !== undefined &&
      !(await moveChat(c.get('user').id, conversation.id, projectId))
    ) {
      throw new HTTPException(404, { message: 'Project not found' });
    }

    if (title !== undefined) {
      await renameChat(c.get('user').id, conversation.id, title);
    }

    if (pinned !== undefined) {
      await pinChat(c.get('user').id, conversation.id, pinned);
    }

    return c.body(null, 204);
  })
  .delete('/:id', idParam, ownedChat, async (c) => {
    await moveToTrash('conversation', c.get('user').id, c.var.conversation.id);

    return c.body(null, 204);
  });

export default conversations;
