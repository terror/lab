import { trashKinds } from '@lab/protocol/details';
import { Hono } from 'hono';
import { z } from 'zod';

import { requireMember } from '../account/members';
import { found } from '../http/found';
import { positiveId, validator } from '../http/validator';
import {
  emptyTrash,
  listTrash,
  purgeFromTrash,
  restoreFromTrash,
} from './service';

const params = validator(
  'param',
  z.object({
    id: positiveId,
    kind: z.enum(trashKinds),
  })
);

const trash = new Hono()
  .use(requireMember)
  .get('/', async (c) =>
    c.json({
      items: await listTrash(c.get('user').id),
    })
  )
  .post('/:kind/:id/restore', params, async (c) => {
    const { id, kind } = c.req.valid('param');

    found(
      await restoreFromTrash(kind, c.get('user').id, id),
      'Not in the Trash'
    );

    return c.body(null, 204);
  })
  .delete('/:kind/:id', params, async (c) => {
    const { id, kind } = c.req.valid('param');

    const purge = await purgeFromTrash(kind, c.get('user').id, id);

    const chats = found(
      purge.status === 'purged' && purge.chats,
      'Not in the Trash'
    );

    return c.json({ chats });
  })
  .delete('/', async (c) => c.json(await emptyTrash(c.get('user').id)));

export default trash;
