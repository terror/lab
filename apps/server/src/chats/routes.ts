import { BACKGROUND_CONTEXT } from '@earendil-works/chord/context';
import { TitleDoc } from '@lab/harness';
import { ARTIFACT_ID_LENGTH, computerPlaces } from '@lab/protocol/details';
import { CHAT_TITLE_LENGTH } from '@lab/protocol/lengths';
import { thinkingLevelSchema } from '@lab/protocol/schemas';
import { Hono } from 'hono';
import { HTTPException } from 'hono/http-exception';
import { z } from 'zod';

import { requireUser } from '../account/auth';
import { arrangeHome, homeApps } from '../artifacts/home';
import { listPins } from '../artifacts/pins';
import { harness } from '../core/harness';
import { found } from '../http/found';
import { command, columns } from '../http/command';
import { rateLimit } from '../http/limits';
import { idParam, positiveId, validator } from '../http/validator';
import { chosenModel, modelChange } from '../models/models';
import { moveChat, newChatWorkspace } from '../projects/service';
import { setChatPlace } from '../sandbox/place';
import { moveToTrash } from '../trash/service';
import {
  createChat,
  keepChat,
  ownedChat,
  pinChat,
  readableChat,
  renameChat,
  startOnce,
} from './actions';
import { running } from './activity';
import { chatForks } from './forks';
import {
  listActive,
  listConversations,
  listSchema,
  listShared,
} from './listing';
import {
  DRAFT_BYTES,
  draftSchema,
  emptyMessage,
  nonEmpty,
  checkAttachments,
} from './messages';
import { chatOrigin } from './origin';
import { shareChat } from './share';
import {
  chatPeople,
  checkPeople,
  leaveChat,
  peopleSchema,
  setPeople,
  sharing,
  workspacePeople,
} from './sharing';
import { chatSides } from './sides';
import transcript from './transcript-routes';
import turns from './turn-routes';
import { listUnread } from './unread';

const spotSide = z.number().min(40).max(10_000);

const spotLine = z.number().min(-10_000).max(100_000);

const arrangement = validator(
  'json',
  z.object({
    apps: z
      .array(
        z.object({
          artifactId: z.string().min(1).max(ARTIFACT_ID_LENGTH),
          conversationId: positiveId,
          spot: z.object({
            height: spotSide,
            width: spotSide,
            x: spotLine,
            y: spotLine,
          }),
        })
      )
      .max(500),
    screen: z.enum(['phone', 'wide']),
  })
);

const creation = validator(
  'json',
  draftSchema
    .extend({
      computer: z.enum(computerPlaces).optional(),
      model: z
        .object({ id: z.string().min(1), provider: z.string().min(1) })
        .optional(),
      people: peopleSchema.min(1).optional(),
      projectId: z.number().int().positive().optional(),
      requestId: z.uuid().optional(),
      thinkingLevel: thinkingLevelSchema.optional(),
    })
    .refine(nonEmpty, emptyMessage)
    .refine(({ people, projectId }) => !people || projectId === undefined, {
      error: 'A shared chat can’t start in a project',
    }),
  DRAFT_BYTES
);

const listQuery = validator('query', listSchema);

const update = validator(
  'json',
  z
    .object({
      aside: z.literal(false).optional(),
      computer: z.enum(computerPlaces).optional(),
      pinned: z.boolean().optional(),
      projectId: z.number().int().positive().nullable().optional(),
      title: z.string().trim().min(1).max(CHAT_TITLE_LENGTH).optional(),
    })
    .refine(
      (value) => Object.values(value).some((field) => field !== undefined),
      {
        error: 'Nothing to update',
      }
    )
);

const conversations = new Hono()
  .use(requireUser)
  .get('/', command(
      { about: 'See your latest chats', agents: 'read', name: 'chat_list', options: ['limit'] },
      z.object({ conversations: z.array(z.object({ id: z.number(), title: z.string().nullable() })) }),
      ({ conversations: chats }) => columns(['Chat', 'Title'], chats.map(({ id, title }) => [String(id), title ?? 'New chat']), 'No chats yet')
    ), listQuery, async (c) =>
    c.json(await listConversations(c.get('user'), c.req.valid('query')))
  )
  .get('/active', async (c) =>
    c.json({ chats: await listActive(c.get('user').id) })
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
  .get('/home', async (c) => c.json({ apps: await homeApps(c.get('user').id) }))
  .patch('/home', arrangement, async (c) => {
    const { apps, screen } = c.req.valid('json');

    await arrangeHome(c.get('user').id, screen, apps);

    return c.body(null, 204);
  })
  .get('/pins', async (c) => c.json({ pins: await listPins(c.get('user').id) }))
  .post('/', rateLimit('messages'), creation, async (c) => {
    const user = c.get('user');
    const {
      attachments,
      computer,
      content: text,
      model,
      people,
      projectId,
      requestId,
      thinkingLevel,
    } = c.req.valid('json');

    const chosen = await chosenModel(model);

    checkAttachments(chosen.model, attachments);

    if (people) {
      await checkPeople(user.id, people);
    }

    const id = await startOnce(user.id, requestId, async () =>
      createChat(user.id, {
        change: modelChange(
          chosen.model,
          thinkingLevel ?? chosen.thinkingLevel
        ),
        computer,
        draft: {
          attachments,
          content: text,
          writer: people
            ? { id: user.id, kind: 'person', name: user.name }
            : { kind: 'owner' },
        },
        people,
        projectId,
        workspaceId: await newChatWorkspace(user.id, projectId),
      })
    );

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
      computer: owned ? c.var.computer : null,
      forks: await chatForks(c.get('user').id, conversation.id),
      id: conversation.id,
      origin: owned ? await chatOrigin(ownerId, conversation.id) : null,
      owned,
      pinned: owned && c.var.pinned,
      projectId: owned ? c.var.projectId : null,
      running: busy.has(conversation.id),
      shared: shared ? await chatPeople(ownerId, conversation.id) : null,
      sides: owned ? await chatSides(ownerId, conversation.id) : [],
      title: doc?.title ?? null,
    });
  })
  .route('/', transcript)
  .route('/', turns)
  .put('/:id/people', idParam, ownedChat, sharing, async (c) => {
    const { conversation, shared } = c.var;

    const { id } = c.get('user');

    const { people } = c.req.valid('json');

    if (shared) {
      await setPeople(id, conversation.id, people);
    } else {
      await shareChat(id, conversation, people);
    }

    return c.body(null, 204);
  })
  .post('/:id/leave', idParam, readableChat, async (c) => {
    found(
      (await leaveChat(c.get('user').id, c.var.conversation.id)) || undefined,
      'You can’t leave your own chat'
    );

    return c.body(null, 204);
  })
  .patch('/:id', command(
      { about: 'Rename a chat', agents: 'never', name: 'chat_rename', takes: { id: 'chat', title: 'title' } },
      z.undefined(),
      () => 'Renamed the chat'
    ), idParam, ownedChat, update, async (c) => {
    const { conversation } = c.var;

    const { aside, computer, pinned, projectId, title } = c.req.valid('json');

    if (aside === false) {
      await keepChat(conversation.id);
    }

    if (
      projectId !== undefined &&
      !(await moveChat(c.get('user').id, conversation.id, projectId))
    ) {
      throw new HTTPException(404, { message: 'Project not found' });
    }

    if (title !== undefined) {
      await renameChat(c.get('user').id, conversation.id, title);
    }

    if (computer !== undefined) {
      await setChatPlace(conversation.id, computer);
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
