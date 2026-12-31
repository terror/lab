import { DICTATION_BYTES } from '@lab/protocol/lengths';
import { Hono } from 'hono';
import { z } from 'zod';

import { requireUser } from '../account/auth';
import { rateLimit } from '../http/limits';
import { BODY_BYTES, megabytes, validator } from '../http/validator';
import { dictationStatus, transcribe } from './service';

const recording = validator(
  'form',
  z.object({
    audio: z
      .instanceof(File)
      .refine(
        ({ size }) => size <= DICTATION_BYTES,
        `Recordings must be up to ${megabytes(DICTATION_BYTES)}`
      ),
    type: z
      .string()
      .regex(/^audio\/(mp4|ogg|webm)$/, 'Recordings must be MP4, Ogg or WebM'),
  }),
  DICTATION_BYTES + BODY_BYTES
);

const dictation = new Hono()
  .use(requireUser)
  .get('/', async (c) => c.json(await dictationStatus()))
  .post('/', rateLimit('dictation'), recording, async (c) => {
    const { id } = c.get('user');

    const { audio, type } = c.req.valid('form');

    return c.json({ text: await transcribe(id, audio, type) });
  });

export default dictation;
