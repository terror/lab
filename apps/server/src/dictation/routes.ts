import { DICTATION_BYTES } from '@lab/protocol/lengths';
import { Hono } from 'hono';
import { z } from 'zod';

import { requireMember } from '../account/members';
import { LEGACY_PATH_WORKSPACE } from '../core/workspaces';
import { rateLimit } from '../http/limits';
import { BODY_BYTES, validator } from '../http/validator';
import { dictationStatus, transcribe } from './service';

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
  .use(requireMember)
  .get('/', async (c) => c.json(await dictationStatus(LEGACY_PATH_WORKSPACE)))
  .post('/', rateLimit('dictation'), recording, async (c) => {
    const { id } = c.get('user');

    const { audio, type } = c.req.valid('form');

    return c.json({
      text: await transcribe(LEGACY_PATH_WORKSPACE, id, audio, type),
    });
  });

export default dictation;
