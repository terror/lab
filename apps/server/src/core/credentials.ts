import type { Credential, CredentialStore } from '@earendil-works/pi-ai';
import { schema } from '@lab/db';
import { and, eq } from 'drizzle-orm';
import {
  createCipheriv,
  createDecipheriv,
  createHash,
  randomBytes,
} from 'node:crypto';
import { z } from 'zod';

import { env } from '../env';
import { db } from './db';
import { mayConnect } from './server-only';
import { inOrder } from './turns';
import { FIRST_WORKSPACE } from './workspaces';

const table = schema.providerCredential;

export function deriveKey(secret: string) {
  return createHash('sha256').update(`${secret}:provider-credentials`).digest();
}

type Secrets = Pick<
  typeof env,
  'BETTER_AUTH_SECRET' | 'LAB_CREDENTIALS_KEY' | 'LAB_CREDENTIALS_KEY_PREVIOUS'
>;

export function keyring(secrets: Secrets) {
  const current = deriveKey(
    secrets.LAB_CREDENTIALS_KEY ?? secrets.BETTER_AUTH_SECRET
  );

  const older = [
    secrets.LAB_CREDENTIALS_KEY_PREVIOUS,
    secrets.BETTER_AUTH_SECRET,
  ].flatMap((secret) => (secret ? [deriveKey(secret)] : []));

  return { current, keys: [current, ...older] };
}

const { current, keys } = keyring(env);

type Binding =
  | `connector:${number}`
  | `provider:${string}`
  | `workspace:${number}:provider:${string}`;

const VERSION = 'v2:';

export function seal(value: unknown, key: Buffer, binding: Binding) {
  const iv = randomBytes(12);

  const cipher = createCipheriv('aes-256-gcm', key, iv);

  cipher.setAAD(Buffer.from(binding));

  const data = Buffer.concat([
    cipher.update(JSON.stringify(value), 'utf8'),
    cipher.final(),
  ]);

  return `${VERSION}${Buffer.concat([iv, cipher.getAuthTag(), data]).toString('base64')}`;
}

function decrypt(sealed: string, key: Buffer, binding: Binding) {
  const bound = sealed.startsWith(VERSION);

  const bytes = Buffer.from(
    bound ? sealed.slice(VERSION.length) : sealed,
    'base64'
  );

  const decipher = createDecipheriv('aes-256-gcm', key, bytes.subarray(0, 12));

  if (bound) {
    decipher.setAAD(Buffer.from(binding));
  }

  decipher.setAuthTag(bytes.subarray(12, 28));

  return Buffer.concat([
    decipher.update(bytes.subarray(28)),
    decipher.final(),
  ]).toString('utf8');
}

export function unsealWith(
  sealed: string,
  binding: Binding,
  candidates: readonly Buffer[]
) {
  for (const [index, key] of candidates.entries()) {
    try {
      return {
        stale: index > 0 || !sealed.startsWith(VERSION),
        value: JSON.parse(decrypt(sealed, key, binding)) as unknown,
      };
    } catch {
      continue;
    }
  }

  return undefined;
}

export function sealSecret(value: unknown, binding: Binding) {
  return seal(value, current, binding);
}

export function openSecret(sealed: string, binding: Binding) {
  return unsealWith(sealed, binding, keys)?.value;
}

function resealed(sealed: string, binding: Binding) {
  const opened = unsealWith(sealed, binding, keys);

  return opened?.stale ? seal(opened.value, current, binding) : undefined;
}

function bindingOf(workspaceId: number, providerId: string): Binding {
  return workspaceId === FIRST_WORKSPACE
    ? `provider:${providerId}`
    : `workspace:${workspaceId}:provider:${providerId}`;
}

function mayOpen(workspaceId: number, sealed: string) {
  return workspaceId === FIRST_WORKSPACE || sealed.startsWith(VERSION);
}

function rowOf(workspaceId: number, providerId: string) {
  return and(
    eq(table.workspaceId, workspaceId),
    eq(table.providerId, providerId)
  );
}

export async function resealSecrets() {
  const auth = schema.connectorAuth;

  const [providers, connectors] = await Promise.all([
    db.select().from(table),
    db.select({ id: auth.connectorId, sealed: auth.state }).from(auth),
  ]);

  for (const { credential: sealed, providerId, workspaceId } of providers) {
    const credential = mayOpen(workspaceId, sealed)
      ? resealed(sealed, bindingOf(workspaceId, providerId))
      : undefined;

    if (credential) {
      await db
        .update(table)
        .set({ credential })
        .where(
          and(rowOf(workspaceId, providerId), eq(table.credential, sealed))
        );
    }
  }

  for (const { id, sealed } of connectors) {
    const state = resealed(sealed, `connector:${id}`);

    if (state) {
      await db
        .update(auth)
        .set({ state })
        .where(and(eq(auth.connectorId, id), eq(auth.state, sealed)));
    }
  }
}

const credentialSchema = z.object({
  env: z.record(z.string(), z.string()).optional(),
  key: z.string().optional(),
  type: z.literal('api_key'),
});

function unseal(workspaceId: number, providerId: string, sealed: string) {
  const opened = mayOpen(workspaceId, sealed)
    ? unsealWith(sealed, bindingOf(workspaceId, providerId), keys)
    : undefined;

  if (!opened) {
    console.error(`Unable to decrypt the ${providerId} credential`);

    return undefined;
  }

  const { data } = credentialSchema.safeParse(opened.value);

  if (!data) {
    console.error(`Unable to read the ${providerId} credential`);
  }

  return data;
}

async function stored(workspaceId: number, providerId: string) {
  try {
    const [row] = await db
      .select({ credential: table.credential })
      .from(table)
      .where(rowOf(workspaceId, providerId));

    return row;
  } catch (error) {
    throw new Error(
      'Database connection lost while looking up this workspace’s keys.',
      { cause: error }
    );
  }
}

const cache = new Map<string, Credential | undefined>();

export function credentials(workspaceId: number): CredentialStore {
  const idOf = (providerId: string) =>
    JSON.stringify([workspaceId, providerId]);

  const inTurn = <T>(providerId: string, task: () => Promise<T>) =>
    inOrder(`credential ${idOf(providerId)}`, task);

  const load = async (providerId: string) => {
    const id = idOf(providerId);

    if (cache.has(id)) {
      return cache.get(id);
    }

    const row = await stored(workspaceId, providerId);

    const credential = row && unseal(workspaceId, providerId, row.credential);

    cache.set(id, credential);

    return credential;
  };

  return {
    read: async (providerId) => {
      if (!mayConnect(workspaceId, providerId)) {
        return undefined;
      }

      const id = idOf(providerId);

      return cache.has(id)
        ? cache.get(id)
        : inTurn(providerId, () => load(providerId));
    },
    list: async () => {
      const rows = await db
        .select()
        .from(table)
        .where(eq(table.workspaceId, workspaceId));

      return rows.flatMap(({ credential, providerId }) => {
        const type = mayConnect(workspaceId, providerId)
          ? unseal(workspaceId, providerId, credential)?.type
          : undefined;

        return type ? [{ providerId, type }] : [];
      });
    },
    modify: (providerId, change) =>
      inTurn(providerId, async () => {
        if (!mayConnect(workspaceId, providerId)) {
          throw new Error('Only the first workspace can use this provider.');
        }

        const next = await change(await load(providerId));

        if (next === undefined) {
          return load(providerId);
        }

        const credential = sealSecret(next, bindingOf(workspaceId, providerId));

        await db
          .insert(table)
          .values({ credential, providerId, workspaceId })
          .onConflictDoUpdate({
            set: { credential },
            target: [table.workspaceId, table.providerId],
          });

        cache.set(idOf(providerId), next);

        return next;
      }),
    delete: (providerId) =>
      inTurn(providerId, async () => {
        await db.delete(table).where(rowOf(workspaceId, providerId));

        cache.set(idOf(providerId), undefined);
      }),
  };
}

export async function apiKey(workspaceId: number, providerId: string) {
  const credential = await credentials(workspaceId).read(providerId);

  return credential?.type === 'api_key' ? credential.key : undefined;
}
