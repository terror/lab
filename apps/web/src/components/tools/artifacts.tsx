import type { Shown } from '@/components/artifacts/app-view';
import type { ToolRecord } from '@/lib/chat/tool-history';
import { plural } from '@/lib/format';
import { readArgs, readDetails } from '@lab/protocol/details';
import { writesApp } from '@lab/protocol/tools';
import {
  Copy,
  Folder,
  History,
  House,
  LayoutGrid,
  LayoutTemplate,
  Pencil,
  Rss,
  Search,
  Trash2,
  UserPlus,
} from 'lucide-react';

import { Building, Live, Superseded } from './artifact-card';
import { counted, namedTitle, quoted, text } from './format';
import { listPreview } from './previews';
import type { ToolRenderers, TypedView } from './types';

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

export function madeApp(
  history: readonly ToolRecord[],
  id: string | undefined
) {
  const record = history.findLast(
    ({ args, details, name }) =>
      writesApp(name) &&
      text(readArgs('artifact_update', args).id) === id &&
      readDetails('artifact_update', details) !== undefined
  );

  return (
    record &&
    shown({
      args: readArgs('artifact_update', record.args),
      details: readDetails('artifact_update', record.details),
    })
  );
}

function latestVersion(history: readonly ToolRecord[], id: string) {
  return Math.max(
    0,
    ...history
      .filter(
        ({ args, name }) =>
          writesApp(name) && text(readArgs('artifact_update', args).id) === id
      )
      .map(
        ({ details }) => readDetails('artifact_update', details)?.version ?? 0
      )
  );
}

function artifactCard(view: TypedView<'artifact_update'>) {
  const artifact = shown(view);

  if (!artifact) {
    if (!view.active) {
      return undefined;
    }

    const id = text(view.args.id);
    const current = madeApp(view.history, id);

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

  return artifact.version < latestVersion(view.history, artifact.id) ? (
    <Superseded artifact={artifact} />
  ) : (
    <Live
      artifact={artifact}
      callId={view.callId}
      test={view.args.test}
      trying={view.active}
    />
  );
}

const appTitle = namedTitle(
  ({ details }: { details: { title: string } | undefined }) => details?.title,
  { unnamed: 'an app' }
);

const writtenTitle = namedTitle(
  ({
    args,
    details,
  }: {
    args: { title: unknown };
    details: { title: string } | undefined;
  }) => text(details?.title) ?? text(args.title),
  { unnamed: 'an app' }
);

function takenOff({
  args,
  details,
}: Pick<TypedView<'artifact_home'>, 'args' | 'details'>) {
  return (details?.shown ?? args.shown) === false;
}

const names = new Intl.ListFormat('en-US');

function appPreview(name: string, meta: string) {
  const title = text(name);

  return listPreview(title ? [{ key: title, label: title, meta }] : []);
}

export const artifactRenderers = {
  artifact_arrange: {
    icon: LayoutGrid,
    preview: ({ details }) =>
      listPreview(
        details?.apps.map(({ title }, index) => ({
          key: String(index),
          label: title,
        }))
      ),
    title: {
      done: 'Arranged the home page',
      running: 'Arranging the home page',
    },
    work: 'thinking',
  },
  artifact_copy: {
    icon: Copy,
    preview: ({ details }) =>
      listPreview(
        details && [
          { chatId: details.chat, key: details.id, label: details.title },
        ]
      ),
    title: { done: 'Copied an app', running: 'Copying an app' },
    work: 'writing',
  },
  artifact_create: {
    icon: LayoutTemplate,
    inline: artifactCard,
    title: writtenTitle('Building an app', 'Built'),
    work: 'writing',
  },
  artifact_delete: {
    icon: Trash2,
    preview: ({ details }) =>
      details && appPreview(details.app.title, 'Deleted'),
    title: { done: 'Deleted an app', running: 'Deleting an app' },
    work: 'thinking',
  },
  artifact_home: {
    icon: House,
    preview: ({ details }) =>
      details &&
      appPreview(
        details.title,
        details.shown ? 'On the home page' : 'Off the home page'
      ),
    title: {
      done: (view) =>
        takenOff(view)
          ? 'Removed an app from the home page'
          : 'Added an app to the home page',
      running: (view) =>
        takenOff(view)
          ? 'Removing an app from the home page'
          : 'Adding an app to the home page',
    },
    work: 'thinking',
  },
  artifact_list: {
    icon: Search,
    preview: ({ details }) =>
      listPreview(
        details?.apps.map(({ chat, id, title }) => ({
          key: `${chat}/${id}`,
          label: title,
        }))
      ),
    summary: ({ details }) => counted(details?.count, 'app'),
    title: {
      done: ({ args }) => `Searched your apps${quoted(args.query)}`,
      running: ({ args }) => `Searching your apps${quoted(args.query)}`,
    },
    work: 'searching',
  },
  artifact_move: {
    icon: Folder,
    preview: ({ details }) =>
      details && appPreview(details.title, details.project ?? 'No project'),
    title: {
      done: ({ details }) =>
        details?.project === null
          ? 'Moved an app out of its project'
          : 'Moved an app into a project',
      running: 'Moving an app',
    },
    work: 'thinking',
  },
  artifact_read: {
    icon: LayoutTemplate,
    preview: ({ details }) =>
      details && appPreview(details.title, `version ${details.version}`),
    title: appTitle('Reading an app', 'Read'),
    work: 'searching',
  },
  artifact_rename: {
    icon: Pencil,
    preview: ({ details }) => details && appPreview(details.title, 'Renamed'),
    title: { done: 'Renamed an app', running: 'Renaming an app' },
    work: 'thinking',
  },
  artifact_restore: {
    icon: History,
    preview: ({ details }) =>
      details && appPreview(details.title, `version ${details.version}`),
    title: { done: 'Restored an app', running: 'Restoring an app' },
    work: 'writing',
  },
  artifact_share: {
    icon: UserPlus,
    preview: ({ details }) =>
      details &&
      appPreview(
        details.app.title,
        details.app.people.length > 0
          ? `Shared with ${names.format(details.app.people)}`
          : 'Not shared'
      ),
    title: {
      done: ({ args }) =>
        args.shared === false ? 'Stopped sharing an app' : 'Shared an app',
      running: ({ args }) =>
        args.shared === false
          ? 'Removing people from an app'
          : 'Sharing an app',
    },
    work: 'thinking',
  },
  artifact_source_add: {
    icon: Rss,
    preview: ({ details }) =>
      details?.source && appPreview(details.source.app, details.source.host),
    title: { done: 'Connected live data', running: 'Connecting live data' },
    work: 'searching',
  },
  artifact_source_remove: {
    icon: Rss,
    preview: ({ details }) =>
      details && appPreview(details.title, details.name),
    title: {
      done: 'Disconnected live data',
      running: 'Disconnecting live data',
    },
    work: 'thinking',
  },
  artifact_state_read: {
    icon: LayoutTemplate,
    preview: ({ details }) =>
      details && appPreview(details.title, plural(details.keys, 'saved value')),
    title: appTitle('Reading saved data', 'Read saved data from'),
    work: 'thinking',
  },
  artifact_state_update: {
    icon: LayoutTemplate,
    preview: ({ details }) => details && appPreview(details.title, details.key),
    title: appTitle('Changing saved data', 'Changed saved data in'),
    work: 'writing',
  },
  artifact_update: {
    icon: LayoutTemplate,
    inline: artifactCard,
    title: writtenTitle('Updating an app', 'Updated'),
    work: 'writing',
  },
  artifact_versions: {
    icon: History,
    preview: ({ details }) =>
      details && appPreview(details.title, plural(details.count, 'version')),
    title: {
      done: 'Checked an app’s versions',
      running: 'Checking an app’s versions',
    },
    work: 'searching',
  },
} satisfies Partial<ToolRenderers>;
