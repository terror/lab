import { plural } from '@/lib/format';
import { readDetails } from '@lab/server/schemas';
import { LayoutTemplate } from 'lucide-react';

import { Building, Live, type Shown, Superseded } from './artifact-card';
import { namedTitle, text } from './format';
import { PreviewList } from './previews';
import {
  type ToolRecord,
  type ToolRenderers,
  type ToolView,
  type TypedView,
} from './types';

function shown({
  args,
  details,
}: Pick<TypedView<'artifact_update'>, 'args' | 'details'>): Shown | undefined {
  return (
    details && {
      html: text(details.content ?? args.content) ?? '',
      id: text(args.id) ?? '',
      kit: details.kit,
      title: text(details.title) ?? 'App',
      version: details.version,
    }
  );
}

const writes = new Set(['artifact_create', 'artifact_update']);

function working(history: readonly ToolRecord[], id: string | undefined) {
  const record = history.findLast(
    ({ args, details, name }) =>
      writes.has(name) &&
      text(args.id) === id &&
      readDetails('artifact_update', details) !== undefined
  );

  return (
    record &&
    shown({
      args: record.args,
      details: readDetails('artifact_update', record.details),
    })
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
    const id = text(view.args.id);
    const current = working(view.history, id);

    return (
      <Building
        callId={view.callId}
        html={text(view.args.content) ?? ''}
        id={id}
        title={text(view.args.title) ?? current?.title ?? 'an app'}
        working={current}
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
  { unnamed: 'an app' }
);

export const artifactRenderers = {
  artifact_create: {
    icon: LayoutTemplate,
    inline: artifactCard,
    title: artifactTitle('Building an app', 'Built'),
    yields: 'app',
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
    title: artifactTitle('Reading an app', 'Read'),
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
    title: artifactTitle('Updating an app', 'Updated'),
  },
} satisfies Partial<ToolRenderers>;
