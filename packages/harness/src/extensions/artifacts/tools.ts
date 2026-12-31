import {
  type ConversationId,
  defineExtension,
  section,
} from '@earendil-works/pi-durable';
import { arr, int, obj, oneOf, opt, str } from '@earendil-works/pi-schema';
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
} from '@lab/protocol/details';

import { templates } from '../../prompts';
import { failure, text } from '../results';
import { labTool, readTool } from '../tool';
import { type Artifact, ArtifactsDoc } from './doc';
import { ARTIFACT_LENGTH, type Edit, applyEdits, artifactEdits } from './edits';

const ARTIFACT_LIMIT = 50;

const slug = {
  maxLength: ARTIFACT_ID_LENGTH,
  minLength: 1,
  pattern: `^${ARTIFACT_ID_CHARACTERS}+$`,
};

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

type ArtifactChange = {
  content?: string;
  edits?: readonly Edit[];
  title?: string;
};

function nextArtifact(
  current: Artifact,
  { content, edits, title }: ArtifactChange
): { artifact: Artifact } | { error: string } {
  const next = edits
    ? applyEdits(current.content, edits)
    : { content: content ?? current.content };

  if ('error' in next) {
    return next;
  }

  if (next.content.length > ARTIFACT_LENGTH) {
    return { error: 'The updated artifact is too long.' };
  }

  return {
    artifact: {
      ...current,
      ...(content === undefined ? {} : { kit: APP_KIT }),
      content: next.content,
      title: title ?? current.title,
      version: current.version + 1,
    },
  };
}

const artifactUpdate = (tryApp: TryApp) =>
  labTool({
    name: 'artifact_update',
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

        const next = nextArtifact(current, args);

        if ('error' in next) {
          return next;
        }

        doc.artifacts[args.id] = next.artifact;

        return { ...next, before: current.content };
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
