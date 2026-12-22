import { plural } from '@/lib/format';
import { readDetails } from '@lab/server/schemas';
import { LayoutTemplate } from 'lucide-react';

import { Building, Live, Superseded } from './artifact-card';
import { namedTitle, text } from './format';
import { PreviewList } from './previews';
import {
  type ToolRecord,
  type ToolRenderers,
  type ToolView,
  type TypedView,
} from './types';

function shown({ args, details }: TypedView<'artifact_update'>) {
  return (
    details && {
      html: text(details.content ?? args.content) ?? '',
      id: text(args.id) ?? '',
      title: text(details.title) ?? 'Artifact',
      version: details.version,
    }
  );
}

function latestVersion(history: readonly ToolRecord[], id: string) {
  return Math.max(
    0,
    ...history
      .filter(
        ({ args, name }) => name.startsWith('artifact_') && text(args.id) === id
      )
      .map(({ details }) => readDetails('artifact_read', details)?.version ?? 0)
  );
}

function artifactCard(view: TypedView<'artifact_update'>) {
  if (view.active) {
    const title = text(view.args.title) ?? 'an artifact';

    return (
      <Building
        callId={view.callId}
        html={text(view.args.content) ?? ''}
        id={text(view.args.id)}
        title={title}
      />
    );
  }

  const artifact = shown(view);

  if (!artifact) {
    return undefined;
  }

  return artifact.version < latestVersion(view.history, artifact.id) ? (
    <Superseded artifact={artifact} />
  ) : (
    <Live artifact={artifact} callId={view.callId} />
  );
}

const artifactTitle = namedTitle(
  ({
    args,
    details,
  }: Pick<ToolView, 'active' | 'args'> & {
    details: { title: string } | undefined;
  }) => text(details?.title) ?? text(args.title),
  { unnamed: 'an artifact' }
);

export const artifactRenderers = {
  artifact_create: {
    icon: LayoutTemplate,
    inline: artifactCard,
    title: artifactTitle('Building an artifact', 'Built'),
    yields: 'file',
  },
  artifact_read: {
    icon: LayoutTemplate,
    preview: ({ details }) => {
      const title = text(details?.title);

      return details && title ? (
        <PreviewList
          items={[
            {
              key: title,
              label: title,
              meta: `version ${details.version}`,
            },
          ]}
        />
      ) : undefined;
    },
    title: artifactTitle('Reading an artifact', 'Read'),
  },
  artifact_state_read: {
    icon: LayoutTemplate,
    preview: ({ details }) => {
      const title = text(details?.title);

      return details && title ? (
        <PreviewList
          items={[
            {
              key: title,
              label: title,
              meta: plural(details.keys, 'saved value'),
            },
          ]}
        />
      ) : undefined;
    },
    title: artifactTitle('Reading saved data', 'Read saved data from'),
  },
  artifact_update: {
    icon: LayoutTemplate,
    inline: artifactCard,
    title: artifactTitle('Updating an artifact', 'Updated'),
  },
} satisfies Partial<ToolRenderers>;
