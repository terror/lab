import { BACKGROUND_CONTEXT } from '@earendil-works/chord/context';
import type { Conversation } from '@earendil-works/pi-durable';
import { setTweaks } from '@lab/app-kit/tweaks';
import { type Artifact, changeArtifact } from '@lab/harness';
import {
  ARTIFACT_ID_CHARACTERS,
  ARTIFACT_ID_LENGTH,
  ARTIFACT_TITLE_LENGTH,
} from '@lab/protocol/details';
import {
  APP_ERROR_LENGTH,
  SOURCE_NAME_LENGTH,
  STORE_KEY_LENGTH,
  STORE_VALUE_LENGTH,
} from '@lab/protocol/lengths';
import { Hono } from 'hono';
import { defineMiddleware } from 'hono/handler';
import { HTTPException } from 'hono/http-exception';
import { z } from 'zod';

import { requireUser } from '../account/auth';
import {
  changeableApp,
  ownedChat,
  readableApp,
  readableChat,
} from '../chats/actions';
import { sharing } from '../chats/sharing';
import { db } from '../core/db';
import { canOpen } from '../core/records';
import { report } from '../core/report';
import { fileHeaders } from '../files/headers';
import { found } from '../http/found';
import { rateLimit } from '../http/limits';
import { idParam, positiveId, validator } from '../http/validator';
import { checkSpend } from '../usage/spend';
import { deleteApp, readArtifact } from './apps';
import { ASK_PROMPT_LENGTH, askModel } from './ask';
import { appImage, copyArtifact } from './copy';
import { holidaysQuery, readHolidays } from './holidays';
import { addToHome, removeFromHome } from './home';
import { appPeople, isGuest, leaveApp, setAppPeople } from './people';
import { pinArtifact, seeArtifact, unpinArtifact } from './pins';
import { ratesQuery, readRates } from './rates';
import { streamSaves } from './saves';
import { listSources, readSource, removeSource } from './sources';
import { deleteValue, readValue, saveValue } from './state';
import { reportTrial } from './trial';
import { restoreVersion, versionsOf } from './versions';
import { readWeather, weatherQuery } from './weather';

const artifactIds = new RegExp(
  `^${ARTIFACT_ID_CHARACTERS}{1,${ARTIFACT_ID_LENGTH}}$`
);

async function live<T>(reading: Promise<T>, subject: string) {
  try {
    return await reading;
  } catch (error) {
    report(error);

    throw new HTTPException(502, {
      message: `The ${subject} couldn’t be loaded.`,
    });
  }
}

const artifactParams = validator(
  'param',
  z.object({
    artifactId: z.string().regex(artifactIds),
    id: positiveId,
  })
);

const sourceParams = validator(
  'param',
  z.object({
    artifactId: z.string().regex(artifactIds),
    id: positiveId,
    name: z.string().min(1).max(SOURCE_NAME_LENGTH),
  })
);

const versionParams = validator(
  'param',
  z.object({
    artifactId: z.string().regex(artifactIds),
    id: positiveId,
    version: positiveId,
  })
);

const imageParams = validator(
  'param',
  z.object({
    artifactId: z.string().regex(artifactIds),
    id: positiveId,
    image: positiveId,
  })
);

const changing = validator(
  'json',
  z.object({
    title: z.string().trim().min(1).max(ARTIFACT_TITLE_LENGTH).optional(),
    tweaks: z.record(z.string(), z.union([z.number(), z.string()])).optional(),
  })
);

const stateKey = validator(
  'query',
  z.object({ key: z.string().min(1).max(STORE_KEY_LENGTH) })
);

const stateValue = validator(
  'json',
  z.object({ value: z.string().max(STORE_VALUE_LENGTH) })
);

const stateSwap = validator(
  'json',
  z.object({
    base: z.string().max(STORE_VALUE_LENGTH).nullable(),
    value: z.string().max(STORE_VALUE_LENGTH),
  })
);

const asking = validator(
  'json',
  z.object({ prompt: z.string().trim().min(1).max(ASK_PROMPT_LENGTH) })
);

const TRIAL_ERRORS = 5;

const trying = validator(
  'json',
  z.object({
    blank: z.boolean(),
    errors: z.array(z.string().max(APP_ERROR_LENGTH)).max(TRIAL_ERRORS),
    tested: z.boolean().default(false),
    version: positiveId,
  })
);

const pinning = validator(
  'json',
  z.object({ projectId: z.number().int().positive().nullable() })
);

const artifact = defineMiddleware<{
  Variables: { artifact: Artifact; conversation: Conversation };
}>(async (c, next) => {
  const read = await readArtifact(
    c.var.conversation.id,
    c.req.param('artifactId') ?? ''
  );

  c.set('artifact', found(read, 'App not found'));

  await next();
});

const artifacts = new Hono()
  .use(requireUser)
  .get('/:artifactId', artifactParams, readableApp, artifact, async (c) => {
    const { content, kit, title, version } = c.var.artifact;

    const { id: userId } = c.get('user');

    const { id } = c.var.conversation;

    const chat = await canOpen(userId, id);

    return c.json({
      chat,
      content,
      guest:
        !chat && (await isGuest(userId, id, c.req.valid('param').artifactId)),
      kit,
      owned: c.var.ownerId === userId,
      title,
      version,
    });
  })
  .get(
    '/:artifactId/images/:image',
    imageParams,
    readableApp,
    artifact,
    async (c) => {
      const { content, mimeType } = found(
        await appImage(
          c.var.ownerId,
          c.var.conversation.id,
          c.var.artifact.content,
          c.req.valid('param').image
        ),
        'Image not found'
      );

      return c.body(new Uint8Array(content), 200, fileHeaders(mimeType));
    }
  )
  .get(
    '/:artifactId/people',
    artifactParams,
    changeableApp,
    artifact,
    async (c) =>
      c.json({
        people: await appPeople(
          c.var.conversation.id,
          c.req.valid('param').artifactId
        ),
      })
  )
  .put(
    '/:artifactId/people',
    artifactParams,
    changeableApp,
    artifact,
    sharing,
    async (c) => {
      await setAppPeople(
        c.get('user').id,
        c.var.conversation.id,
        c.req.valid('param').artifactId,
        c.req.valid('json').people
      );

      return c.body(null, 204);
    }
  )
  .put(
    '/:artifactId/home',
    artifactParams,
    readableApp,
    artifact,
    async (c) => {
      await addToHome(
        db,
        [c.get('user').id],
        c.var.conversation.id,
        c.req.valid('param').artifactId
      );

      return c.body(null, 204);
    }
  )
  .delete('/:artifactId/home', artifactParams, readableApp, async (c) => {
    await removeFromHome(
      c.get('user').id,
      c.var.conversation.id,
      c.req.valid('param').artifactId
    );

    return c.body(null, 204);
  })
  .post('/:artifactId/leave', artifactParams, readableApp, async (c) => {
    await leaveApp(
      c.get('user').id,
      c.var.conversation.id,
      c.req.valid('param').artifactId
    );

    return c.body(null, 204);
  })
  .patch(
    '/:artifactId',
    artifactParams,
    changeableApp,
    artifact,
    changing,
    async (c) => {
      const { conversation } = c.var;

      const { title, tweaks } = c.req.valid('json');

      if (tweaks && !setTweaks(c.var.artifact.content, tweaks)) {
        throw new HTTPException(400, {
          message: 'The app doesn’t have those tweaks',
        });
      }

      await conversation.commit(
        (tx) =>
          changeArtifact(
            tx,
            conversation.id,
            c.req.valid('param').artifactId,
            (current) => ({
              ...current,
              content:
                (tweaks && setTweaks(current.content, tweaks)) ??
                current.content,
              title: title ?? current.title,
            })
          ),
        BACKGROUND_CONTEXT
      );

      return c.body(null, 204);
    }
  )
  .delete(
    '/:artifactId',
    artifactParams,
    changeableApp,
    artifact,
    async (c) => {
      await deleteApp(c.var.conversation, c.req.valid('param').artifactId);

      return c.body(null, 204);
    }
  )
  .post(
    '/:artifactId/copy',
    rateLimit('messages'),
    artifactParams,
    readableApp,
    artifact,
    async (c) => {
      const { conversation, ownerId, shared } = c.var;

      const id = await copyArtifact(
        c.get('user').id,
        { id: conversation.id, ownerId, shared },
        c.req.valid('param').artifactId,
        c.var.artifact
      );

      return c.json({ id }, 201);
    }
  )
  .get(
    '/:artifactId/versions',
    artifactParams,
    readableChat,
    artifact,
    async (c) => {
      const versions = await versionsOf(
        c.var.conversation,
        c.req.valid('param').artifactId
      );

      return c.json({
        versions: versions
          .map(({ at, title, version }) => ({
            at: new Date(at).toISOString(),
            title,
            version,
          }))
          .toReversed(),
      });
    }
  )
  .get(
    '/:artifactId/versions/:version',
    versionParams,
    readableChat,
    artifact,
    async (c) => {
      const { artifactId, version } = c.req.valid('param');

      const versions = await versionsOf(c.var.conversation, artifactId);

      const { content, kit, title } = found(
        versions.find((item) => item.version === version),
        'Version not found'
      );

      return c.json({ content, kit, title, version });
    }
  )
  .post(
    '/:artifactId/versions/:version/restore',
    versionParams,
    ownedChat,
    artifact,
    async (c) => {
      const { artifactId, version } = c.req.valid('param');

      found(
        await restoreVersion(c.var.conversation, artifactId, version),
        'Version not found'
      );

      return c.body(null, 204);
    }
  )
  .put(
    '/:artifactId/pin',
    artifactParams,
    changeableApp,
    artifact,
    pinning,
    async (c) => {
      found(
        await pinArtifact(
          c.get('user').id,
          c.var.conversation.id,
          c.req.valid('param').artifactId,
          c.req.valid('json').projectId,
          c.var.artifact.version
        ),
        'Project not found'
      );

      return c.body(null, 204);
    }
  )
  .post(
    '/:artifactId/pin/seen',
    artifactParams,
    changeableApp,
    artifact,
    async (c) => {
      await seeArtifact(
        c.var.conversation.id,
        c.req.valid('param').artifactId,
        c.var.artifact.version
      );

      return c.body(null, 204);
    }
  )
  .delete('/:artifactId/pin', artifactParams, changeableApp, async (c) => {
    await unpinArtifact(c.var.conversation.id, c.req.valid('param').artifactId);

    return c.body(null, 204);
  })
  .get(
    '/:artifactId/state',
    artifactParams,
    readableApp,
    artifact,
    stateKey,
    async (c) => {
      const { artifactId } = c.req.valid('param');

      return c.json({
        value: await readValue(
          c.var.conversation.id,
          artifactId,
          c.req.valid('query').key
        ),
      });
    }
  )
  .put(
    '/:artifactId/state',
    artifactParams,
    readableApp,
    artifact,
    stateKey,
    stateValue,
    async (c) => {
      await saveValue(
        { ownerId: c.var.ownerId, userId: c.get('user').id },
        c.var.conversation.id,
        c.req.valid('param').artifactId,
        { key: c.req.valid('query').key, value: c.req.valid('json').value }
      );

      return c.body(null, 204);
    }
  )
  .patch(
    '/:artifactId/state',
    artifactParams,
    readableApp,
    artifact,
    stateKey,
    stateSwap,
    async (c) =>
      c.json(
        await saveValue(
          { ownerId: c.var.ownerId, userId: c.get('user').id },
          c.var.conversation.id,
          c.req.valid('param').artifactId,
          { ...c.req.valid('json'), key: c.req.valid('query').key }
        )
      )
  )
  .delete(
    '/:artifactId/state',
    artifactParams,
    readableApp,
    artifact,
    stateKey,
    async (c) => {
      await deleteValue(
        c.var.conversation.id,
        c.req.valid('param').artifactId,
        c.req.valid('query').key
      );

      return c.body(null, 204);
    }
  )
  .post('/:artifactId/trial', artifactParams, readableChat, trying, (c) => {
    const { version, ...trial } = c.req.valid('json');

    reportTrial(
      c.var.conversation.id,
      c.req.valid('param').artifactId,
      version,
      trial
    );

    return c.body(null, 204);
  })
  .get(
    '/:artifactId/weather',
    rateLimit('live'),
    artifactParams,
    readableApp,
    validator('query', weatherQuery),
    async (c) =>
      c.json(await live(readWeather(c.req.valid('query')), 'forecast'))
  )
  .get(
    '/:artifactId/rates',
    rateLimit('live'),
    artifactParams,
    readableApp,
    validator('query', ratesQuery),
    async (c) =>
      c.json(await live(readRates(c.req.valid('query')), 'exchange rates'))
  )
  .get(
    '/:artifactId/holidays',
    rateLimit('live'),
    artifactParams,
    readableApp,
    validator('query', holidaysQuery),
    async (c) =>
      c.json(await live(readHolidays(c.req.valid('query')), 'holidays'))
  )
  .get('/:artifactId/sources', artifactParams, changeableApp, async (c) =>
    c.json({
      sources: await listSources({
        artifactId: c.req.valid('param').artifactId,
        conversationId: c.var.conversation.id,
      }),
    })
  )
  .delete(
    '/:artifactId/sources/:name',
    sourceParams,
    changeableApp,
    async (c) => {
      const { artifactId, name } = c.req.valid('param');

      found(
        await removeSource(
          { artifactId, conversationId: c.var.conversation.id },
          name
        ),
        'Live data not found'
      );

      return c.body(null, 204);
    }
  )
  .get(
    '/:artifactId/sources/:name',
    rateLimit('live'),
    sourceParams,
    readableApp,
    async (c) => {
      const { artifactId, name } = c.req.valid('param');

      return c.json(
        found(
          await readSource(
            { artifactId, conversationId: c.var.conversation.id },
            name
          ),
          `This app has no live source called “${name}” yet.`
        )
      );
    }
  )
  .post(
    '/:artifactId/ask',
    rateLimit('asks'),
    artifactParams,
    changeableApp,
    artifact,
    asking,
    async (c) => {
      const { id } = c.get('user');

      await checkSpend(id);

      return c.json({
        text: await askModel(
          id,
          c.var.conversation.id,
          c.req.valid('json').prompt,
          c.req.raw.signal
        ),
      });
    }
  );

export const appEvents = new Hono()
  .use(requireUser)
  .get('/', idParam, readableApp, (c) =>
    streamSaves(c, c.var.conversation.id, c.get('user').id)
  );

export default artifacts;
