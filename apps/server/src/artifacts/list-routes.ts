import { ARTIFACT_ID_LENGTH } from '@lab/protocol/details';
import { Hono } from 'hono';
import { z } from 'zod';

import { requireMember } from '../account/members';
import { words } from '../core/text';
import { positiveId, searchText, validator } from '../http/validator';
import { arrangeHome, homeApps } from './home';
import { openApps } from './people';
import { listPins } from './pins';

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

const listing = validator(
  'query',
  z.object({
    search: searchText.optional(),
  })
);

export const homeScreen = new Hono()
  .use(requireMember)
  .get('/', async (c) => c.json({ apps: await homeApps(c.get('user').id) }))
  .patch('/', arrangement, async (c) => {
    const { apps, screen } = c.req.valid('json');

    await arrangeHome(c.get('user').id, screen, apps);

    return c.body(null, 204);
  });

export const libraryApps = new Hono()
  .use(requireMember)
  .get('/', listing, async (c) => {
    const { search } = c.req.valid('query');

    return c.json({
      apps: await openApps(
        c.get('user').id,
        search === undefined ? [] : words(search)
      ),
    });
  });

export const pinnedApps = new Hono()
  .use(requireMember)
  .get('/', async (c) => c.json({ pins: await listPins(c.get('user').id) }));
