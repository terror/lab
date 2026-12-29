import {
  type ConversationId,
  type EntryRecord,
  type Tx,
  defineEntry,
  defineExtension,
  section,
} from '@earendil-works/pi-durable';
import {
  arr,
  compile,
  int,
  obj,
  oneOf,
  opt,
  str,
} from '@earendil-works/pi-schema';
import {
  type AppProblems,
  checkAppEdit,
  checkNewApp,
} from '@lab/app-kit/check';
import { APP_KIT } from '@lab/app-kit/kit';
import { APP_TEST_ACTIONS } from '@lab/protocol/app-test';
import { assertNever } from '@lab/protocol/assert';
import {
  ARTIFACT_ID_CHARACTERS,
  ARTIFACT_ID_LENGTH,
  ARTIFACT_TITLE_LENGTH,
  appWriters,
  readDetails,
} from '@lab/protocol/details';

import { pages } from '../pages';
import { descriptions, templates } from '../prompts';
import { closestText } from './closest';
import { conversationDoc } from './docs';
import { failure, text } from './results';
import { labTool, readTool } from './tool';

export const ARTIFACT_LENGTH = 300_000;

const ARTIFACT_LIMIT = 50;

const slug = {
  maxLength: ARTIFACT_ID_LENGTH,
  minLength: 1,
  pattern: `^${ARTIFACT_ID_CHARACTERS}+$`,
};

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
  if (message.isError || !appWriters.has(message.toolName)) {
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

export type AppTrial = {
  blank: boolean;
  errors: readonly string[];
  tested: boolean;
  tries: number;
};

export type TryApp = (
  app: {
    artifactId: string;
    conversationId: ConversationId;
    testing: boolean;
    version: number;
  },
  signal: AbortSignal | undefined
) => Promise<AppTrial | undefined>;

const APP_REPAIRS = 2;

const TEST_STEPS = 10;

const TEST_TARGET_LENGTH = 200;

async function review(
  tryApp: TryApp,
  problems: AppProblems | undefined,
  app: Parameters<TryApp>[0],
  signal: AbortSignal | undefined
) {
  if (problems) {
    return `\n\n${templates.appProblems(problems)}`;
  }

  const trial = await tryApp(app, signal);

  return trial
    ? `\n\n${templates.appTrial({ ...trial, stop: trial.tries > APP_REPAIRS })}`
    : '';
}

const appTest = opt(
  arr(
    obj({
      do: oneOf(APP_TEST_ACTIONS, {
        description:
          'click a control, type text in a field, press a key such as Enter in the last field, see that text is on the screen, or check that it is gone.',
      }),
      target: str({
        description:
          'The words on the control or its label, the key, or the text to look for.',
        maxLength: TEST_TARGET_LENGTH,
        minLength: 1,
      }),
      text: opt(
        str({
          description: 'What to type, or the option to choose.',
          maxLength: TEST_TARGET_LENGTH,
        })
      ),
    }),
    {
      description:
        'What a person does first with the app and what they should then see, run in a hidden copy that starts with nothing saved.',
      maxItems: TEST_STEPS,
      minItems: 1,
    }
  )
);

const artifactCreate = (tryApp: TryApp) =>
  labTool({
    name: 'artifact_create',
    description: descriptions.artifactCreate,
    callers: ['model'],
    parameters: obj({
      id: str({
        description:
          'A short id for the artifact, lowercase letters, digits, and dashes, unique in this chat.',
        ...slug,
      }),
      title: str({
        description: 'A short title shown above the artifact.',
        maxLength: ARTIFACT_TITLE_LENGTH,
        minLength: 1,
      }),
      content: str({
        description:
          'The complete HTML document, with all CSS and JavaScript inline.',
        maxLength: ARTIFACT_LENGTH,
        minLength: 1,
      }),
      test: appTest,
    }),
    execute: async ({ content, id, test, title }, api, context) => {
      const result = await api.commit(async (tx) => {
        const doc = await tx.doc(ArtifactsDoc, api.conversationId);

        if (doc.artifacts[id]) {
          return 'exists';
        }

        if (Object.keys(doc.artifacts).length >= ARTIFACT_LIMIT) {
          return 'full';
        }

        doc.artifacts[id] = {
          content,
          kind: 'html',
          kit: APP_KIT,
          title,
          version: 1,
        };

        return 'created';
      }, context);

      switch (result) {
        case 'created': {
          const details = {
            id,
            kit: APP_KIT,
            size: content.length,
            title,
            version: 1,
          };

          await api.details(details, context);

          const notes = await review(
            tryApp,
            checkNewApp(content),
            {
              artifactId: id,
              conversationId: api.conversationId,
              testing: test !== undefined,
              version: 1,
            },
            context.abortSignal
          );

          return {
            details,
            output: text(
              `Showed the artifact "${title}" (${id}, version 1, ${content.length} characters) to the user.${notes}`
            ),
          };
        }
        case 'exists':
          return failure(`An artifact with the id "${id}" already exists.`);
        case 'full':
          return failure(`This chat already has ${ARTIFACT_LIMIT} artifacts.`);
        default:
          return assertNever(result);
      }
    },
  });

export const artifactId = str({
  description: 'The artifact id.',
  ...slug,
});

type Edit = { all?: boolean; new: string; old: string };

export function applyEdits(
  content: string,
  edits: readonly Edit[],
  limit = Number.POSITIVE_INFINITY
) {
  return edits.reduce<{ content: string } | { error: string }>(
    (current, edit, index) => {
      if ('error' in current) {
        return current;
      }

      const parts = current.content.split(edit.old);

      const matches = parts.length - 1;

      if (edit.all ? matches === 0 : matches !== 1) {
        const closest =
          matches === 0 ? closestText(current.content, edit.old) : undefined;

        return {
          error: [
            `Edit ${index + 1} must match ${edit.all ? 'at least' : 'exactly'} once, but its old text matches ${matches} times.`,
            ...(closest === undefined
              ? []
              : [`The closest text is:\n\n${closest}`]),
          ].join(' '),
        };
      }

      const growth = matches * (edit.new.length - edit.old.length);

      if (current.content.length + growth > limit) {
        return {
          error: `Edit ${index + 1} makes the text longer than ${limit} characters.`,
        };
      }

      return { content: parts.join(edit.new) };
    },
    { content }
  );
}

export const artifactEdits = arr(
  obj({
    new: str({
      description: 'The replacement text.',
      maxLength: ARTIFACT_LENGTH,
    }),
    old: str({
      description: 'Text that appears exactly once in the current version.',
      maxLength: ARTIFACT_LENGTH,
      minLength: 1,
    }),
  }),
  { maxItems: 50, minItems: 1 }
);

const artifactUpdate = (tryApp: TryApp) =>
  labTool({
    name: 'artifact_update',
    description: descriptions.artifactUpdate,
    callers: ['model'],
    parameters: obj({
      content: opt(
        str({
          description: 'The complete new HTML document.',
          maxLength: ARTIFACT_LENGTH,
          minLength: 1,
        })
      ),
      edits: opt(artifactEdits),
      id: artifactId,
      test: appTest,
      title: opt(
        str({
          description: 'A new title.',
          maxLength: ARTIFACT_TITLE_LENGTH,
          minLength: 1,
        })
      ),
    }),
    execute: async (args, api, context) => {
      if ((args.content === undefined) === (args.edits === undefined)) {
        return failure(
          args.edits
            ? 'Pass either edits or content, not both. To replace the whole document, call this again with content and leave edits out.'
            : 'Pass either edits or content.'
        );
      }

      const result = await api.commit(async (tx) => {
        const doc = await tx.doc(ArtifactsDoc, api.conversationId);

        const current = doc.artifacts[args.id];

        if (!current) {
          return { error: `No artifact has the id "${args.id}".` };
        }

        const next = args.edits
          ? applyEdits(current.content, args.edits)
          : { content: args.content ?? current.content };

        if ('error' in next || next.content.length > ARTIFACT_LENGTH) {
          return 'error' in next
            ? next
            : { error: 'The updated artifact is too long.' };
        }

        const updated = {
          ...current,
          ...(args.content === undefined ? {} : { kit: APP_KIT }),
          content: next.content,
          title: args.title ?? current.title,
          version: current.version + 1,
        };

        doc.artifacts[args.id] = updated;

        return { artifact: updated, before: current.content };
      }, context);

      if ('error' in result) {
        return failure(result.error);
      }

      const { content, kit, title, version } = result.artifact;

      const details = {
        content,
        id: args.id,
        size: content.length,
        title,
        version,
        ...(kit === undefined ? {} : { kit }),
      };

      await api.details(details, context);

      const notes = await review(
        tryApp,
        checkAppEdit(result.before, content),
        {
          artifactId: args.id,
          conversationId: api.conversationId,
          testing: args.test !== undefined,
          version,
        },
        context.abortSignal
      );

      return {
        details,
        output: text(
          `Updated the artifact "${title}" (${args.id}) to version ${version}, ${content.length} characters.${notes}`
        ),
      };
    },
  });

const FOUND_LIMIT = 8;

const FOUND_AROUND = 400;

function partsAround(content: string, find: string) {
  const at = Array.from(
    content.matchAll(new RegExp(RegExp.escape(find), 'gi')),
    ({ index }) => index
  );

  return at.reduce<{ from: number; to: number }[]>((merged, index) => {
    const from = Math.max(0, index - FOUND_AROUND);
    const to = index + find.length + FOUND_AROUND;
    const last = merged.at(-1);

    return last && from <= last.to
      ? [...merged.slice(0, -1), { from: last.from, to }]
      : [...merged, { from, to }];
  }, []);
}

function foundText(content: string, find: string) {
  const parts = partsAround(content, find);

  if (parts.length === 0) {
    return `Nothing in it matches "${find}".`;
  }

  return [
    ...parts
      .slice(0, FOUND_LIMIT)
      .map(
        ({ from, to }) =>
          `From character ${from}:\n\n${content.slice(from, to)}`
      ),
    ...(parts.length > FOUND_LIMIT
      ? [`${parts.length - FOUND_LIMIT} more parts match.`]
      : []),
  ].join('\n\n');
}

const artifactRead = readTool({
  name: 'artifact_read',
  description: descriptions.artifactRead,
  parameters: obj({
    find: opt(
      str({
        description:
          'Text to look for. Only the parts around it are returned, which is enough for most edits.',
        maxLength: 200,
        minLength: 1,
      })
    ),
    id: artifactId,
    offset: opt(
      int({ description: 'Character offset to read from.', minimum: 0 })
    ),
  }),
  execute: async (args, api, context) => {
    const doc = await api.snapshot(ArtifactsDoc, api.conversationId, context);

    const artifact = doc?.artifacts[args.id];

    if (!artifact) {
      return failure(`No artifact has the id "${args.id}".`);
    }

    return {
      details: {
        id: args.id,
        title: artifact.title,
        version: artifact.version,
      },
      output: text(
        `"${artifact.title}" version ${artifact.version}, ${artifact.content.length} characters:\n\n${
          args.find === undefined
            ? artifact.content.slice(args.offset ?? 0)
            : foundText(artifact.content, args.find)
        }`
      ),
    };
  },
});

export function appTools(tryApp: TryApp) {
  return defineExtension({
    name: 'lab.artifacts',
    sections: [section('artifacts', () => templates.artifacts)],
    tools: [artifactCreate(tryApp), artifactRead, artifactUpdate(tryApp)],
  });
}
