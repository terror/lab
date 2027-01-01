import { BACKGROUND_CONTEXT } from '@earendil-works/chord/context';
import { TitleDoc } from '@lab/harness';
import { type ListedActivity, listedActivities } from '@lab/protocol/activity';
import { conversationTitle } from '@lab/protocol/chats';
import { computerPlaces } from '@lab/protocol/details';
import { thinkingLevelSchema } from '@lab/protocol/schemas';
import { Hono } from 'hono';
import { z } from 'zod';

import { requireUser } from '../account/auth';
import { byPerson } from '../actions/action';
import { harness } from '../core/harness';
import { commands } from '../http/command';
import { found } from '../http/found';
import { rateLimit } from '../http/limits';
import { table } from '../http/table';
import { validator } from '../http/validator';
import { chosenModel, modelChange } from '../models/models';
import { findProject } from '../projects/service';
import { setChatPlace } from '../sandbox/place';
import { ownedChat, readableChat } from '../transcript/gates';
import { chatDelete, chatMove, chatPin, chatRename } from './actions';
import { running } from './activity';
import { keepChat } from './changes';
import { chatParam, chatTakes } from './chat-param';
import { chatForks } from './forks';
import {
  listActive,
  listConversations,
  listSchema,
  sharedSchema,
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
import { shareChat, shareWithNamed } from './share';
import {
  chatPeople,
  checkPeople,
  leaveChat,
  peopleSchema,
  setPeople,
  sharing,
  workspacePeople,
  sharingChange,
} from './sharing';
import { chatSides } from './sides';
import { createChat, startOnce } from './start';
import { checkLasting, dropTemporary } from './temporary';
import transcript from './transcript-routes';
import turns from './turn-routes';
import { listUnread } from './unread';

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
      temporary: z.literal(true).optional(),
      thinkingLevel: thinkingLevelSchema.optional(),
    })
    .refine(nonEmpty, emptyMessage)
    .refine(({ people, projectId }) => !people || projectId === undefined, {
      error: 'A shared chat can’t start in a project',
    })
    .refine(
      ({ computer, people, projectId, temporary }) =>
        !temporary || !(computer ?? people ?? projectId),
      {
        error:
          'A temporary chat can’t be shared, use a computer or start in a project',
      }
    ),
  DRAFT_BYTES
);

const listQuery = validator('query', listSchema);

const sharedQuery = validator('query', sharedSchema);

const update = validator(
  'json',
  z
    .object({
      aside: z.literal(false).optional(),
      computer: z.enum(computerPlaces).optional(),
      pinned: z.boolean().optional(),
      projectId: z
        .number()
        .int()
        .positive()
        .nullable()
        .optional()
        .describe('Number of the project, from `lab projects`'),
      title: chatRename.input.shape.title.optional(),
    })
    .refine(
      (value) => Object.values(value).some((field) => field !== undefined),
      {
        error: 'Nothing to update',
      }
    )
);

const activityWords: Record<ListedActivity, string> = {
  idle: '',
  running: 'Answering',
  unread: 'New',
  waiting: 'Asking',
};

const chatList = commands(
  'See your chats',
  z.object({
    conversations: z.array(
      z.object({
        activity: z.enum(listedActivities),
        id: z.number(),
        owned: z.boolean(),
        pinned: z.boolean(),
        projectId: z.number().nullable(),
        shared: z.boolean(),
        title: z.string().nullable(),
      })
    ),
    next: z.string().nullable(),
  }),
  {
    about: 'See your latest chats',
    name: 'chat_list',
    options: { limit: 20 },
    show: ({ conversations: chats }) =>
      table(
        ['Chat', 'Title', ''],
        chats.map(({ activity, id, title }) => [
          String(id),
          conversationTitle(title),
          activityWords[activity],
        ]),
        'No chats yet'
      ),
  }
);

const sharedList = commands(
  'See the chats you share',
  z.object({
    chats: z.array(
      z.object({
        activity: z.enum(listedActivities),
        id: z.number(),
        owned: z.boolean(),
        shared: z.boolean(),
        title: z.string().nullable(),
      })
    ),
    next: z.string().nullable(),
  }),
  {
    about: 'See the chats you share with others',
    name: 'chat_shared',
    options: { limit: 100 },
    show: ({ chats }) =>
      table(
        ['Chat', 'Title', ''],
        chats.map(({ id, owned, title }) => [
          String(id),
          conversationTitle(title),
          owned ? 'Yours' : '',
        ]),
        'No shared chats yet'
      ),
  }
);

const chatChange = commands(
  'Change a chat',
  z.undefined(),
  {
    about: 'Move a chat into a project',
    name: 'chat_move',
    show: (_, { id }) => `Moved chat ${id} into the project`,
    takes: { ...chatTakes, projectId: 'project' },
  },
  {
    about: 'Pin a chat to the top of your list',
    name: 'chat_pin',
    set: { pinned: true },
    show: (_, { id }) => `Pinned chat ${id}`,
    takes: chatTakes,
  },
  {
    about: 'Rename a chat',
    name: 'chat_rename',
    show: (_, { id }) => `Renamed chat ${id}`,
    takes: { ...chatTakes, title: 'title' },
  },
  {
    about: 'Take a chat out of its project',
    name: 'chat_take_out',
    set: { projectId: null },
    show: (_, { id }) => `Took chat ${id} out of its project`,
    takes: chatTakes,
  },
  {
    about: 'Unpin a chat',
    name: 'chat_unpin',
    set: { pinned: false },
    show: (_, { id }) => `Unpinned chat ${id}`,
    takes: chatTakes,
  }
);

const chatLeaving = commands('Leave a shared chat', z.undefined(), {
  about: 'Leave a chat someone shared with you',
  asks: 'You can’t open it again unless they share it with you again.',
  name: 'chat_leave',
  show: (_, { id }) => `Left chat ${id}`,
  takes: chatTakes,
});

const names = new Intl.ListFormat('en');

const chatSharing = commands(
  'Share a chat with someone, or stop',
  z.object({ people: z.array(z.string()) }),
  {
    about: 'Share a chat with someone who uses this Lab',
    asks: 'They can read the whole chat, including what Lab looked up, and write in it. You can’t make it private again.',
    name: 'chat_share',
    set: { shared: true },
    show: ({ people }, { id }) =>
      `Chat ${id} is shared with ${names.format(people)}`,
    takes: { ...chatTakes, person: 'person' },
  },
  {
    about: 'Remove someone from a chat you share',
    name: 'chat_unshare',
    set: { shared: false },
    show: ({ people }, { id }) =>
      people.length > 0
        ? `Chat ${id} is shared with ${names.format(people)}`
        : `Nobody else is in chat ${id} now`,
    takes: { ...chatTakes, person: 'person' },
  }
);

const chatDeletion = commands('Move a chat to the trash', z.undefined(), {
  about: 'Move a chat to the trash',
  name: 'chat_delete',
  show: (_, { id }) => `Moved chat ${id} to the trash`,
  takes: chatTakes,
});

const conversations = new Hono()
  .use(requireUser)
  .get('/', chatList, listQuery, async (c) =>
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
  .get('/shared', sharedList, sharedQuery, async (c) =>
    c.json(await listShared(c.get('user').id, c.req.valid('query')))
  )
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
      temporary,
      thinkingLevel,
    } = c.req.valid('json');

    if (projectId !== undefined) {
      found(await findProject(user.id, projectId), 'Project not found');
    }

    const chosen = await chosenModel(model);

    checkAttachments(chosen.model, attachments);

    if (people) {
      await checkPeople(user.id, people);
    }

    const id = await startOnce(user.id, requestId, () =>
      createChat(user.id, {
        change: modelChange(
          chosen.model,
          thinkingLevel ?? chosen.thinkingLevel
        ),
        computer,
        draft: {
          attachments,
          content: text,
          requestId,
          writer: people
            ? { id: user.id, kind: 'person', name: user.name }
            : { kind: 'owner' },
        },
        people,
        projectId,
        temporary,
      })
    );

    return c.json({ id }, 201);
  })
  .get('/:id', chatParam, readableChat, async (c) => {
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
      temporary: c.var.temporary,
      title: doc?.title ?? null,
    });
  })
  .route('/', transcript)
  .route('/', turns)
  .put('/:id/people', chatParam, ownedChat, sharing, async (c) => {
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
  .patch(
    '/:id/people',
    chatSharing,
    chatParam,
    ownedChat,
    sharingChange,
    async (c) =>
      c.json({
        people: await shareWithNamed(
          c.get('user').id,
          c.var.conversation,
          c.req.valid('json')
        ),
      })
  )
  .post('/:id/leave', chatLeaving, chatParam, readableChat, async (c) => {
    found(
      (await leaveChat(c.get('user').id, c.var.conversation.id)) || undefined,
      'You can’t leave your own chat'
    );

    return c.body(null, 204);
  })
  .patch('/:id', chatChange, chatParam, ownedChat, update, async (c) => {
    const { conversation } = c.var;

    checkLasting(c.var.temporary);

    const by = byPerson(c.get('user').id);

    const { aside, computer, pinned, projectId, title } = c.req.valid('json');

    if (aside === false) {
      await keepChat(conversation.id);
    }

    if (projectId !== undefined) {
      await chatMove.run(by, {
        chat_id: conversation.id,
        project_id: projectId ?? undefined,
      });
    }

    if (title !== undefined) {
      await chatRename.run(by, { chat_id: conversation.id, title });
    }

    if (computer !== undefined) {
      await setChatPlace(conversation.id, computer);
    }

    if (pinned !== undefined) {
      await chatPin.run(by, { chat_id: conversation.id, pinned });
    }

    return c.body(null, 204);
  })
  .delete('/:id', chatDeletion, chatParam, ownedChat, async (c) => {
    if (c.var.temporary) {
      await dropTemporary(c.get('user').id, c.var.conversation.id);

      return c.body(null, 204);
    }

    await chatDelete.run(byPerson(c.get('user').id), {
      chat_id: c.var.conversation.id,
    });

    return c.body(null, 204);
  });

export default conversations;
