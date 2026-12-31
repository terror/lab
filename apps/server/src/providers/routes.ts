import { getBunServer } from '@hono/bun';
import { LOCAL, trialVerdict } from '@lab/protocol/local';
import { Hono } from 'hono';
import { HTTPException } from 'hono/http-exception';
import { z } from 'zod';

import { requireServerAdmin } from '../account/auth';
import { requireMember } from '../account/members';
import { credentials } from '../core/credentials';
import { type Field, addressField, keyField } from '../core/fields';
import { NO_KEY } from '../core/own-servers';
import { LEGACY_PATH_WORKSPACE } from '../core/workspaces';
import { speechProviders } from '../dictation/own-speech';
import { found } from '../http/found';
import type { BunServer } from '../http/live-stream';
import { keyParam, validator } from '../http/validator';
import { LOCAL_EXAMPLE, checkLocal, nearbyServer } from '../models/local';
import { keyProviders, refreshLocal } from '../models/models';
import { tryLocal } from '../models/try-local';
import { placeProviders } from '../places/service';
import { sandboxProviders } from '../sandbox/active-provider';
import { searchProviders } from '../web/service';

const connection = validator(
  'json',
  z.object({
    apiKey: z.string().trim().min(1).optional(),
    method: z.literal('api_key'),
    onlyNew: z.boolean().optional(),
    settings: z.record(z.string(), z.string().trim().min(1)).optional(),
  })
);

type Entry = {
  about?: string;
  check?: (
    address: string,
    key: string,
    settings: Record<string, string>
  ) => Promise<string>;
  fields: Field[];
  id: string;
  name: string;
};

const localDetails = {
  check: checkLocal,
  fields: [addressField(LOCAL_EXAMPLE), { ...keyField, optional: true }],
};

const providerKinds = [
  {
    id: 'model',
    label: 'Models',
    providers: (): Entry[] =>
      keyProviders().map(({ id, name }) => ({
        ...(id === LOCAL ? localDetails : { fields: [keyField] }),
        id,
        name,
      })),
  },
  {
    id: 'search',
    label: 'Web search',
    providers: (): Entry[] =>
      searchProviders.toSorted((a, b) => a.name.localeCompare(b.name)),
  },
  {
    id: 'maps',
    label: 'Maps',
    providers: (): Entry[] =>
      placeProviders.map(({ id, name }) => ({ fields: [keyField], id, name })),
  },
  {
    id: 'dictation',
    label: 'Dictation',
    providers: (): Entry[] => speechProviders,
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

async function suggested(entry: ReturnType<typeof allProviders>[number]) {
  const address = entry.id === LOCAL ? await nearbyServer() : undefined;

  return address
    ? {
        ...entry,
        about: 'Lab found this server on the computer it runs on.',
        fields: entry.fields.map((field) =>
          field.id === 'address' ? { ...field, value: address } : field
        ),
      }
    : entry;
}

function provider(id: string) {
  return found(
    allProviders().find((candidate) => candidate.id === id),
    'Provider not found'
  );
}

const providers = new Hono()
  .use(requireMember)
  .use(requireServerAdmin)
  .get('/', async (c) => {
    const stored = new Set(
      (await credentials(LEGACY_PATH_WORKSPACE).list()).map(
        ({ providerId }) => providerId
      )
    );

    const entries = await Promise.all(
      allProviders().map(async (entry) =>
        stored.has(entry.id) ? entry : suggested(entry)
      )
    );

    const list = entries.map(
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
    const { check, fields, id, name } = provider(c.req.valid('param').id);

    const { apiKey, onlyNew, settings } = c.req.valid('json');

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

    if (check) {
      env.address = await check(env.address ?? '', apiKey ?? NO_KEY, env);
    }

    await credentials(LEGACY_PATH_WORKSPACE).modify(id, async (stored) => {
      if (onlyNew && stored) {
        throw new HTTPException(409, {
          message: `${name} is already connected. Change it in Settings → Providers.`,
        });
      }

      return {
        key: apiKey ?? NO_KEY,
        type: 'api_key',
        ...(Object.keys(env).length > 0 && { env }),
      };
    });

    if (id === LOCAL) {
      await refreshLocal();
    }

    return c.body(null, 204);
  })
  .post(
    '/local/try',
    validator('json', z.object({ id: z.string().min(1) })),
    async (c) => {
      getBunServer<BunServer | undefined>(c)?.timeout(c.req.raw, 0);

      const trial = await tryLocal(c.req.valid('json').id);

      return c.json({ ...trial, verdict: trialVerdict(trial) });
    }
  )
  .delete('/:id', keyParam, async (c) => {
    const { id } = provider(c.req.valid('param').id);

    await credentials(LEGACY_PATH_WORKSPACE).delete(id);

    return c.body(null, 204);
  });

export default providers;
