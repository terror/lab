import { Hono } from 'hono';
import { z } from 'zod';

import { requireUser } from '../account/auth';
import { createChat } from '../chats/actions';
import { MESSAGE_BYTES, MESSAGE_LENGTH } from '../chats/messages';
import { rateLimit } from '../http/limits';
import { plainText, validator } from '../http/validator';
import { modelChange, requireDefaultModel } from '../models/models';
import { createKey, readKey, removeKey, requireKey } from './service';

const message = validator(
  'json',
  z.object({
    content: plainText
      .trim()
      .min(1, 'Send some text or a link')
      .max(MESSAGE_LENGTH, 'This message is too long'),
  }),
  MESSAGE_BYTES
);

const send = new Hono()
  .get('/key', requireUser, async (c) =>
    c.json({ key: await readKey(c.get('user').id) })
  )
  .post('/key', requireUser, async (c) =>
    c.json(await createKey(c.get('user').id), 201)
  )
  .delete('/key', requireUser, async (c) => {
    const { id } = c.get('user');

    await removeKey(id);

    return c.json({ key: await readKey(id) });
  })
  .post('/', requireKey, rateLimit('messages'), message, async (c) => {
    const { model, thinkingLevel } = await requireDefaultModel();

    const id = await createChat(c.get('user').id, {
      change: modelChange(model, thinkingLevel),
      draft: { attachments: [], content: c.req.valid('json').content },
    });

    return c.json({ id }, 201);
  });

export default send;
