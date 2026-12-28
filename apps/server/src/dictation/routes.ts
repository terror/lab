import { DICTATION_BYTES } from '@lab/protocol/lengths';
import { Hono } from 'hono';
import { z } from 'zod';

import { requireUser } from '../account/auth';
import { rateLimit } from '../http/limits';
import { BODY_BYTES, validator } from '../http/validator';
import { checkSpend } from '../usage/spend';
import { canTranscribe, transcribe } from './service';

const recording = validator(
  'form',
  z.object({
    audio: z
      .instanceof(File)
      .refine(
        ({ size }) => size <= DICTATION_BYTES,
        'Recordings must be up to 10 MB'
      ),
    type: z
      .string()
      .regex(/^audio\/(mp4|ogg|webm)$/, 'Recordings must be MP4, Ogg or WebM'),
  }),
  DICTATION_BYTES + BODY_BYTES
);

const dictation = new Hono()
  .use(requireUser)
  .get('/', async (c) => c.json({ available: await canTranscribe() }))
  .post('/', rateLimit('dictation'), recording, async (c) => {
    const { id } = c.get('user');

    await checkSpend(id);

    const { audio, type } = c.req.valid('form');

    return c.json({ text: await transcribe(id, audio, type) });
  });

export default dictation;
