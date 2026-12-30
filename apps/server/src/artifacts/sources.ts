import type { ConversationId } from '@earendil-works/pi-durable';
import { schema } from '@lab/db';
import { SOURCE_LIMIT, SOURCE_VALUE_LENGTH } from '@lab/protocol/lengths';
import { and, asc, eq, inArray } from 'drizzle-orm';
import { HTTPException } from 'hono/http-exception';

import { limitResponses, publicFetch } from '../core/addresses';
import { db } from '../core/db';
import { announceSave } from './saves';

const table = schema.appSource;

const TIMEOUT_MS = 10_000;

const RETRY_MS = 60_000;

const DAY_MS = 24 * 60 * 60_000;

const headers = {
  accept: 'application/json',
  'accept-encoding': 'identity',
  'user-agent': 'Lab/1.0',
};

const fetchPublic = limitResponses(publicFetch);

type Source = typeof table.$inferSelect;

type Place = { artifactId: string; conversationId: ConversationId };

function ofApp({ artifactId, conversationId }: Place) {
  return and(
    eq(table.conversationId, conversationId),
    eq(table.artifactId, artifactId)
  );
}

function named(place: Place, name: string) {
  return and(ofApp(place), eq(table.name, name));
}

function filled(address: string) {
  return address.replaceAll(
    /\{today(?:-(\d{1,4}))?\}/g,
    (_, days: string | undefined) =>
      new Date(Date.now() - Number(days ?? 0) * DAY_MS)
        .toISOString()
        .slice(0, 10)
  );
}

export function sourceHost(address: string) {
  const url =
    /^https:\/\/[\u0021-\u007e]+$/.test(address) && !address.includes('\\')
      ? URL.parse(filled(address))
      : null;

  return url && !url.username && !url.password ? url.host : undefined;
}

export async function fetchSource(address: string) {
  const { host, href } = new URL(filled(address));

  const response = await fetchPublic(href, {
    headers,
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });

  if (!response.ok) {
    await response.body?.cancel();

    const location = response.headers.get('location');

    throw new Error(
      location
        ? `${host} sends this address on to ${new URL(location, href).href}`
        : `${host} answered with ${response.status}`
    );
  }

  const value = await response.text();

  if (value.length > SOURCE_VALUE_LENGTH) {
    throw new Error(
      `${host} sent more than ${SOURCE_VALUE_LENGTH.toLocaleString('en-US')} characters`
    );
  }

  try {
    JSON.parse(value);
  } catch {
    throw new Error(`${host} didn’t send JSON`);
  }

  return value;
}

function problem(error: unknown) {
  return error instanceof Error ? error.message : String(error);
}

export function listSources(place: Place) {
  return db
    .select({
      error: table.error,
      minutes: table.minutes,
      name: table.name,
      url: table.url,
    })
    .from(table)
    .where(ofApp(place))
    .orderBy(asc(table.name));
}

export async function addSource(
  place: Place,
  {
    minutes,
    name,
    ownerId,
    url,
  }: Pick<Source, 'minutes' | 'name' | 'ownerId' | 'url'>
) {
  const others = (await listSources(place)).filter(
    (source) => source.name !== name
  );

  if (others.length >= SOURCE_LIMIT) {
    throw new HTTPException(400, {
      message: `An app can have up to ${SOURCE_LIMIT} live sources.`,
    });
  }

  const value = await fetchSource(url);

  const now = new Date();

  const read = { error: null, minutes, readAt: now, triedAt: now, url, value };

  await db
    .insert(table)
    .values({ ...place, ...read, name, ownerId })
    .onConflictDoUpdate({
      set: read,
      target: [table.conversationId, table.artifactId, table.name],
    });

  announceSave(place.conversationId, {
    artifactId: place.artifactId,
    key: `source:${name}`,
  });

  return value;
}

export async function removeSource(place: Place, name: string) {
  const [removed] = await db
    .delete(table)
    .where(named(place, name))
    .returning({ name: table.name });

  if (removed) {
    announceSave(place.conversationId, {
      artifactId: place.artifactId,
      key: `source:${name}`,
    });
  }

  return removed;
}

export async function copySources(
  ownerId: string,
  from: ConversationId,
  to: ConversationId,
  artifactIds: string[]
) {
  const rows = await db
    .select()
    .from(table)
    .where(
      and(
        eq(table.conversationId, from),
        inArray(table.artifactId, artifactIds)
      )
    );

  if (rows.length > 0) {
    await db
      .insert(table)
      .values(rows.map((row) => ({ ...row, conversationId: to, ownerId })));
  }
}

function dueIn({ error, minutes, triedAt }: Source) {
  const every = error === null ? minutes * 60_000 : RETRY_MS;

  return triedAt ? triedAt.getTime() + every - Date.now() : 0;
}

async function refresh(source: Source) {
  const triedAt = new Date();

  const read = await fetchSource(source.url).then(
    (value) => ({ error: null, readAt: triedAt, triedAt, value }),
    (error: unknown) => ({ error: problem(error), triedAt })
  );

  await db
    .update(table)
    .set(read)
    .where(and(named(source, source.name), eq(table.url, source.url)));

  return { ...source, ...read };
}

const refreshing = new Map<string, Promise<Source>>();

function refreshed(source: Source) {
  const key = [
    source.conversationId,
    source.artifactId,
    source.name,
    source.url,
  ].join('/');

  const running =
    refreshing.get(key) ??
    refresh(source).finally(() => refreshing.delete(key));

  refreshing.set(key, running);

  return running;
}

export async function readSource(place: Place, name: string) {
  const [kept] = await db.select().from(table).where(named(place, name));

  if (!kept) {
    return undefined;
  }

  const source = dueIn(kept) > 0 ? kept : await refreshed(kept);

  return {
    at: source.readAt?.toISOString() ?? null,
    error: source.error,
    value: source.value,
    wait: Math.max(dueIn(source), 1000),
  };
}
