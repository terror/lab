import { getBunServer } from '@hono/bun';
import { LOCAL } from '@lab/protocol/local';
import { Hono } from 'hono';
import { HTTPException } from 'hono/http-exception';
import { z } from 'zod';

import { requireAdmin, requireUser } from '../account/auth';
import { credentials } from '../core/credentials';
import { NO_KEY } from '../core/own-servers';
import { found } from '../http/found';
import type { BunServer } from '../http/live-stream';
import { keyParam, validator } from '../http/validator';
import { LOCAL_EXAMPLE, checkLocal } from '../models/local';
import { keyProviders, refreshLocal } from '../models/models';
import { tryLocal } from '../models/try-local';
import { placeProviders } from '../places/service';
import { sandboxProviders } from '../sandbox/active-provider';
import { refreshTools } from '../services';
import { EXA_FREE } from '../web/exa-free';
import { SEARXNG, SEARXNG_EXAMPLE, checkSearxng } from '../web/searxng';
import { searchProviders } from '../web/service';

const connection = validator(
  'json',
  z.object({
    apiKey: z.string().trim().min(1).optional(),
    method: z.literal('api_key'),
    settings: z.record(z.string(), z.string().trim().min(1)).optional(),
  })
);

type Field = {
  id: string;
  label: string;
  optional?: boolean;
  placeholder?: string;
  secret: boolean;
};

const keyField: Field = { id: 'apiKey', label: 'API key', secret: true };

type Entry = { about?: string; fields: Field[]; id: string; name: string };

function addressField(placeholder: string): Field {
  return { id: 'address', label: 'Address', placeholder, secret: false };
}

const localFields: Field[] = [
  addressField(LOCAL_EXAMPLE),
  { ...keyField, optional: true },
];

const searchDetails: Partial<Record<string, Omit<Entry, 'id' | 'name'>>> = {
  [EXA_FREE]: {
    about:
      'Free, with a limit on searches each day. Exa sees what Lab searches for.',
    fields: [],
  },
  [SEARXNG]: { fields: [addressField(SEARXNG_EXAMPLE)] },
};

const servers = new Map<
  string,
  (address: string, key: string) => Promise<string>
>([
  [LOCAL, checkLocal],
  [SEARXNG, checkSearxng],
]);

const providerKinds = [
  {
    id: 'model',
    label: 'Models',
    providers: (): Entry[] =>
      keyProviders().map(({ id, name }) => ({
        fields: id === LOCAL ? localFields : [keyField],
        id,
        name,
      })),
  },
  {
    id: 'search',
    label: 'Web search',
    providers: (): Entry[] =>
      searchProviders.map(({ id, name }) => ({
        ...(searchDetails[id] ?? { fields: [keyField] }),
        id,
        name,
      })),
  },
  {
    id: 'maps',
    label: 'Maps',
    providers: (): Entry[] =>
      placeProviders.map(({ id, name }) => ({ fields: [keyField], id, name })),
  },
  {
    id: 'computer',
    label: 'Computer',
    providers: (): Entry[] => sandboxProviders,
  },
] as const;

function allProviders() {
  return providerKinds.flatMap(({ id: kind, label, providers: list }) =>
    list().map((entry) => ({ ...entry, kind, kindLabel: label }))
  );
}

function provider(id: string) {
  return found(
    allProviders().find((candidate) => candidate.id === id),
    'Provider not found'
  );
}

const providers = new Hono()
  .use(requireUser)
  .use(requireAdmin)
  .get('/', async (c) => {
    const stored = new Set(
      (await credentials.list()).map(({ providerId }) => providerId)
    );

    const list = allProviders().map(
      ({ about, fields, id, kind, kindLabel, name }) => ({
        about,
        configured: stored.has(id),
        fields,
        id,
        kind,
        kindLabel,
        name,
      })
    );

    return c.json({ providers: list });
  })
  .put('/:id', keyParam, connection, async (c) => {
    const { fields, id } = provider(c.req.valid('param').id);

    const { apiKey, settings } = c.req.valid('json');

    const values: Record<string, string | undefined> = { ...settings, apiKey };

    const missing = fields.find(
      (field) => !field.optional && !values[field.id]
    );

    if (missing) {
      throw new HTTPException(400, { message: `${missing.label} is required` });
    }

    const env = Object.fromEntries(
      fields.flatMap(({ id: field }) =>
        field !== 'apiKey' && settings?.[field]
          ? [[field, settings[field]]]
          : []
      )
    );

    const check = servers.get(id);

    if (check) {
      env.address = await check(env.address ?? '', apiKey ?? NO_KEY);
    }

    await credentials.modify(id, async () => ({
      key: apiKey ?? NO_KEY,
      type: 'api_key',
      ...(Object.keys(env).length > 0 && { env }),
    }));

    if (id === LOCAL) {
      await refreshLocal();
    }

    await refreshTools();

    return c.body(null, 204);
  })
  .post(
    '/local/try',
    validator('json', z.object({ id: z.string().min(1) })),
    async (c) => {
      getBunServer<BunServer | undefined>(c)?.timeout(c.req.raw, 0);

      return c.json(await tryLocal(c.req.valid('json').id));
    }
  )
  .delete('/:id', keyParam, async (c) => {
    const { id } = provider(c.req.valid('param').id);

    await credentials.delete(id);

    await refreshTools();

    return c.body(null, 204);
  });

export default providers;
