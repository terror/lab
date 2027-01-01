import { conversationTitle } from '@lab/protocol/chats';
import { trashKinds } from '@lab/protocol/details';
import { Hono } from 'hono';
import { HTTPException } from 'hono/http-exception';
import { z } from 'zod';

import { requireUser } from '../account/auth';
import { commands } from '../http/command';
import { found } from '../http/found';
import { table } from '../http/table';
import { positiveId, validator } from '../http/validator';
import { MISSING } from './actions';
import {
  emptyTrash,
  listTrash,
  purgeFromTrash,
  restoreFromTrash,
} from './service';

const params = validator(
  'param',
  z.object({
    id: positiveId.describe('Its number, from `lab trash`'),
    kind: z.enum(trashKinds),
  })
);

const kindNames = { conversation: 'Chat', project: 'Project' } as const;

const chatInTrash = { kind: 'conversation' };

const projectInTrash = { kind: 'project' };

const trashList = commands(
  'See what is in your Trash',
  z.object({
    items: z.array(
      z.object({
        deletedAt: z.string(),
        id: z.number(),
        kind: z.enum(trashKinds),
        title: z.string().nullable(),
      })
    ),
  }),
  {
    about: 'See what’s in your Trash',
    name: 'trash_list',
    show: ({ items }) =>
      table(
        ['Number', 'Kind', 'Title'],
        items.map(({ id, kind, title }) => [
          String(id),
          kindNames[kind],
          conversationTitle(title),
        ]),
        'The Trash is empty'
      ),
  }
);

const restoration = commands(
  'Restore something from the Trash',
  z.undefined(),
  {
    about: 'Take a chat out of the Trash',
    name: 'chat_restore',
    set: chatInTrash,
    show: (_, { id }) => `Restored chat ${id}`,
    takes: { id: 'chat' },
  },
  {
    about: 'Take a project out of the Trash, with its chats',
    name: 'project_restore',
    set: projectInTrash,
    show: (_, { id }) => `Restored project ${id}`,
    takes: { id: 'project' },
  }
);

const FOREVER = 'This can’t be undone.';

const purging = commands(
  'Delete something in the Trash forever',
  z.object({ chats: z.array(z.number()) }),
  {
    about: 'Delete a chat in the Trash forever',
    asks: FOREVER,
    name: 'chat_purge',
    set: chatInTrash,
    show: (_, { id }) => `Deleted chat ${id} forever`,
    takes: { id: 'chat' },
  },
  {
    about: 'Delete a project in the Trash forever',
    asks: FOREVER,
    name: 'project_purge',
    set: projectInTrash,
    show: (_, { id }) => `Deleted project ${id} forever`,
    takes: { id: 'project' },
  }
);

const emptying = commands(
  'Empty the Trash',
  z.object({ chats: z.array(z.number()), failed: z.number() }),
  {
    about: 'Empty the Trash',
    asks: FOREVER,
    name: 'trash_empty',
    show: ({ failed }) => {
      if (failed > 0) {
        throw new HTTPException(409, {
          message: `Couldn’t delete ${failed} ${failed === 1 ? 'item' : 'items'}. Try again later.`,
        });
      }

      return 'Emptied the Trash';
    },
  }
);

const trash = new Hono()
  .use(requireUser)
  .get('/', trashList, async (c) =>
    c.json({
      items: await listTrash(c.get('user').id),
    })
  )
  .post('/:kind/:id/restore', restoration, params, async (c) => {
    const { id, kind } = c.req.valid('param');

    found(await restoreFromTrash(kind, c.get('user').id, id), MISSING);

    return c.body(null, 204);
  })
  .delete('/:kind/:id', purging, params, async (c) => {
    const { id, kind } = c.req.valid('param');

    const purge = await purgeFromTrash(kind, c.get('user').id, id);

    const chats = found(purge.status === 'purged' && purge.chats, MISSING);

    return c.json({ chats });
  })
  .delete('/', emptying, async (c) =>
    c.json(await emptyTrash(c.get('user').id))
  );

export default trash;
