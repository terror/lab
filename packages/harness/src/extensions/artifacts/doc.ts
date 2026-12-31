import {
  type ConversationId,
  type EntryRecord,
  type Tx,
  defineEntry,
} from '@earendil-works/pi-durable';
import { compile, obj, str } from '@earendil-works/pi-schema';
import { assertNever } from '@lab/protocol/assert';
import { readDetails } from '@lab/protocol/details';
import { writesApp } from '@lab/protocol/tools';

import { pages } from '../../pages';
import { conversationDoc } from '../docs';

export type Artifact = {
  content: string;
  kind: 'html';
  kit?: number;
  title: string;
  version: number;
};

export const ArtifactsDoc = conversationDoc<{
  artifacts: Record<string, Artifact>;
}>('lab.artifacts', () => ({ artifacts: {} }));

type AppChange = {
  at: number;
  content: string;
  id: string;
  kit?: number;
  title: string;
  version: number;
};

export const AppEntry = defineEntry<AppChange>('lab.app');

export const AppDeletionEntry =
  defineEntry<Pick<AppChange, 'at' | 'id' | 'title'>>('lab.app-deletion');

const authored = compile(obj({ content: str() }, { open: true }));

type Rewind = {
  artifacts: Record<string, Artifact>;
  created: Record<string, string>;
};

type ToolResultMessage = Extract<
  NonNullable<EntryRecord['model']>[number],
  { role: 'toolResult' }
>;

function rewoundResult(
  { artifacts, created }: Rewind,
  message: ToolResultMessage
): Rewind {
  if (!writesApp(message.toolName)) {
    return { artifacts, created };
  }

  const details = readDetails('artifact_update', message.details);

  if (!details) {
    return { artifacts, created };
  }

  const {
    content = created[message.toolCallId] ?? '',
    id,
    title,
    version,
    ...rest
  } = details;

  const kit = rest.kit === undefined ? {} : { kit: rest.kit };

  return {
    artifacts: {
      ...artifacts,
      [id]: { content, kind: 'html', title, version, ...kit },
    },
    created,
  };
}

function rewound({ artifacts, created }: Rewind, entry: EntryRecord): Rewind {
  if (AppDeletionEntry.is(entry)) {
    const { [entry.data.id]: _, ...rest } = artifacts;

    return { artifacts: rest, created };
  }

  if (AppEntry.is(entry)) {
    const { at: _, id, ...change } = entry.data;

    return {
      artifacts: { ...artifacts, [id]: { ...change, kind: 'html' } },
      created,
    };
  }

  const message = entry.model?.[0];

  if (!message) {
    return { artifacts, created };
  }

  switch (message.role) {
    case 'assistant': {
      const calls = message.content.flatMap((part) =>
        part.type === 'toolCall' &&
        part.name === 'artifact_create' &&
        authored.check(part.arguments)
          ? [[part.id, part.arguments.content] as const]
          : []
      );

      return {
        artifacts,
        created: { ...created, ...Object.fromEntries(calls) },
      };
    }
    case 'system':
    case 'user':
      return { artifacts, created };
    case 'toolResult':
      return rewoundResult({ artifacts, created }, message);
    default:
      return assertNever(message);
  }
}

async function foldEntries<T>(
  tx: Tx,
  conversationId: ConversationId,
  step: (state: T, entry: EntryRecord) => T,
  state: T
): Promise<T> {
  let reduced = state;

  for await (const items of pages((cursor) =>
    tx.scanEntries({ conversationId, order: 'ascending' }, 100, cursor)
  )) {
    reduced = items.reduce(step, reduced);
  }

  return reduced;
}

const unwound: Rewind = { artifacts: {}, created: {} };

export async function rewindArtifacts(tx: Tx, conversationId: ConversationId) {
  const { artifacts } = await foldEntries(tx, conversationId, rewound, unwound);

  (await tx.doc(ArtifactsDoc, conversationId)).artifacts = artifacts;
}

export async function artifactVersions(
  tx: Tx,
  conversationId: ConversationId,
  id: string
) {
  const history = await foldEntries<{
    rewind: Rewind;
    versions: (Artifact & { at: number })[];
  }>(
    tx,
    conversationId,
    ({ rewind, versions }, entry) => {
      const next = rewound(rewind, entry);

      const artifact = next.artifacts[id];

      if (!artifact) {
        return { rewind: next, versions: [] };
      }

      if (artifact === rewind.artifacts[id]) {
        return { rewind: next, versions };
      }

      const at = AppEntry.is(entry)
        ? entry.data.at
        : (entry.model?.[0]?.timestamp ?? 0);

      return {
        rewind: next,
        versions: [
          ...versions.filter(({ version }) => version !== artifact.version),
          { ...artifact, at },
        ],
      };
    },
    { rewind: unwound, versions: [] }
  );

  return history.versions;
}

export async function changeArtifact(
  tx: Tx,
  conversationId: ConversationId,
  id: string,
  change: (current: Artifact) => Omit<Artifact, 'kind' | 'version'>
) {
  const { artifacts } = await tx.doc(ArtifactsDoc, conversationId);

  const current = artifacts[id];

  if (!current) {
    return undefined;
  }

  const { content, kit, title } = change({ ...current });

  const changed = {
    content,
    title,
    version: current.version + (content === current.content ? 0 : 1),
    ...(kit === undefined ? {} : { kit }),
  };

  artifacts[id] = { ...changed, kind: 'html' };

  await tx.appendEntry(AppEntry, conversationId, {
    data: { ...changed, at: Date.now(), id },
  });

  return changed;
}

export async function deleteArtifact(
  tx: Tx,
  conversationId: ConversationId,
  id: string
) {
  const { artifacts } = await tx.doc(ArtifactsDoc, conversationId);

  const current = artifacts[id];

  if (!current) {
    return;
  }

  const { title } = current;

  delete artifacts[id];

  await tx.appendEntry(AppDeletionEntry, conversationId, {
    data: { at: Date.now(), id, title },
  });
}
