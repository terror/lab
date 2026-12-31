import {
  SOURCE_NAME_LENGTH,
  STORE_KEY_LENGTH,
  STORE_VALUE_LENGTH,
} from '@lab/protocol/lengths';
import { Hono } from 'hono';
import { HTTPException } from 'hono/http-exception';
import { z } from 'zod';

import { requireMember } from '../account/members';
import { report } from '../core/report';
import { found } from '../http/found';
import { rateLimit } from '../http/limits';
import {
  appId,
  appParams,
  idParam,
  plainText,
  positiveId,
  validator,
} from '../http/validator';
import { artifact, changeableApp, readableApp } from '../transcript/gates';
import { holidaysQuery, readHolidays } from './holidays';
import { ratesQuery, readRates } from './rates';
import { streamSaves } from './saves';
import { listSources, readSource, removeSource } from './sources';
import { deleteValue, readValue, saveValue } from './state';
import { readWeather, weatherQuery } from './weather';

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

const sourceParams = validator(
  'param',
  z.object({
    artifactId: appId,
    id: positiveId,
    name: plainText.min(1).max(SOURCE_NAME_LENGTH),
  })
);

const stateKey = validator(
  'query',
  z.object({ key: plainText.min(1).max(STORE_KEY_LENGTH) })
);

const stateValue = validator(
  'json',
  z.object({ value: plainText.max(STORE_VALUE_LENGTH) })
);

const stateSwap = validator(
  'json',
  z.object({
    base: plainText.max(STORE_VALUE_LENGTH).nullable(),
    value: plainText.max(STORE_VALUE_LENGTH),
  })
);

const appData = new Hono()
  .use(
    '/:artifactId/:data{state|weather|rates|holidays|sources}/*',
    requireMember
  )
  .get(
    '/:artifactId/state',
    appParams,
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
    appParams,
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
    appParams,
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
    appParams,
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
  .get(
    '/:artifactId/weather',
    rateLimit('live'),
    appParams,
    readableApp,
    validator('query', weatherQuery),
    async (c) =>
      c.json(await live(readWeather(c.req.valid('query')), 'forecast'))
  )
  .get(
    '/:artifactId/rates',
    rateLimit('live'),
    appParams,
    readableApp,
    validator('query', ratesQuery),
    async (c) =>
      c.json(await live(readRates(c.req.valid('query')), 'exchange rates'))
  )
  .get(
    '/:artifactId/holidays',
    rateLimit('live'),
    appParams,
    readableApp,
    validator('query', holidaysQuery),
    async (c) =>
      c.json(await live(readHolidays(c.req.valid('query')), 'holidays'))
  )
  .get('/:artifactId/sources', appParams, changeableApp, async (c) =>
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
  );

export const appEvents = new Hono()
  .use(requireMember)
  .get('/', idParam, readableApp, (c) =>
    streamSaves(c, c.var.conversation.id, c.get('user').id)
  );

export default appData;
