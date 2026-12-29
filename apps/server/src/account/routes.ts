import { schema } from '@lab/db';
import { PERSON_NAME_LENGTH } from '@lab/protocol/lengths';
import { imageTypes } from '@lab/protocol/schemas';
import { eq } from 'drizzle-orm';
import { Hono } from 'hono';
import { HTTPException } from 'hono/http-exception';
import { z } from 'zod';

import { db } from '../core/db';
import { report } from '../core/report';
import { isAdmin } from '../core/standing';
import { pruneUploads, storeUpload } from '../files/storage';
import { rateLimit } from '../http/limits';
import { BODY_BYTES, plainText, validator } from '../http/validator';
import { leave } from '../people/access';
import { eraseSelf } from '../people/removal';
import { clearSiteData, requireUser } from './auth';
import { exportAccount } from './export';

const PICTURE_BYTES = 5 * 1024 * 1024;

const naming = validator(
  'json',
  z.object({
    name: plainText
      .transform((value) => value.replaceAll(/\s+/g, ' ').trim())
      .pipe(z.string().min(1).max(PERSON_NAME_LENGTH)),
  })
);

const picture = validator(
  'form',
  z.object({
    picture: z
      .instanceof(File)
      .refine(
        ({ size, type }) =>
          imageTypes.some((imageType) => imageType === type) &&
          size <= PICTURE_BYTES,
        'Choose a PNG, JPEG, GIF, or WebP image up to 5 MB'
      ),
  }),
  PICTURE_BYTES + BODY_BYTES
);

async function setImage(userId: string, image: string | null) {
  await db.update(schema.user).set({ image }).where(eq(schema.user.id, userId));

  void pruneUploads(userId).catch(report);
}

const profile = new Hono()
  .use(requireUser)
  .get('/', (c) => c.json({ admin: isAdmin(c.get('user')) }))
  .patch('/', naming, async (c) => {
    const { name } = c.req.valid('json');

    await db
      .update(schema.user)
      .set({ name })
      .where(eq(schema.user.id, c.get('user').id));

    return c.json({ name });
  })
  .get('/export', async (c) => {
    c.header('content-disposition', 'attachment; filename="lab-export.json"');

    return c.json(await exportAccount(c.get('user')));
  })
  .delete('/', async (c) => {
    const user = c.get('user');

    if (isAdmin(user)) {
      throw new HTTPException(403, {
        message: 'The admin account can’t be deleted',
      });
    }

    await eraseSelf(user);

    c.header(...clearSiteData);

    return c.body(null, 204);
  })
  .post('/leave', async (c) => {
    await leave(c.get('user').id);

    return c.body(null, 204);
  })
  .put('/picture', rateLimit('uploads'), picture, async (c) => {
    const user = c.get('user');

    const { picture: file } = c.req.valid('form');

    const upload = await storeUpload(user.id, {
      content: new Uint8Array(await file.arrayBuffer()),
      mimeType: file.type,
    });

    const image = `/api/uploads/${upload}`;

    await setImage(user.id, image);

    return c.json({ image });
  })
  .delete('/picture', async (c) => {
    await setImage(c.get('user').id, null);

    return c.body(null, 204);
  });

export default profile;
