import { plural } from '@/lib/format';
import { conversationTitle } from '@lab/protocol/chats';
import type { ToolDetails } from '@lab/protocol/details';
import { FileText, Folder } from 'lucide-react';

import { counted, namedTitle, readRange, text } from './format';
import { PreviewList, passagePreview } from './previews';
import type { ToolRenderers, TypedView } from './types';

type Project = NonNullable<ToolDetails<'project_create'>['project']>;

type View = TypedView<'project_create' | 'project_update'>;

const fileTitle = namedTitle(
  ({ details }: TypedView<'project_file_read'>) => details?.name,
  { named: (name) => name, unnamed: 'a project file' }
);

function projectItem({ id, name }: Project) {
  return {
    key: String(id),
    label: text(name) ?? 'Untitled project',
    projectId: id,
  };
}

function projectPreview({ details }: View) {
  return details?.project ? (
    <PreviewList items={[projectItem(details.project)]} />
  ) : undefined;
}

const projectTitle = namedTitle(({ details }: View) => details?.project?.name, {
  unnamed: 'a project',
});

type FileView = TypedView<'project_file_add' | 'project_file_delete'>;

function filePreview({ details }: FileView) {
  return details?.project ? (
    <PreviewList items={[projectItem(details.project)]} />
  ) : undefined;
}

const changedTitle = namedTitle(
  ({ details }: FileView) => details?.file?.name,
  {
    unnamed: 'a project file',
  }
);

export const projectRenderers = {
  chat_move: {
    icon: Folder,
    preview: ({ details }) => {
      if (!details) {
        return undefined;
      }

      const { chat, project } = details;

      return (
        <PreviewList
          items={[
            {
              chatId: chat.id,
              key: String(chat.id),
              label: conversationTitle(text(chat.title)),
              meta: text(project?.name) ?? 'No project',
            },
          ]}
        />
      );
    },
    title: ({ active, details }) => {
      if (active) {
        return 'Moving a chat';
      }

      return details?.project === null
        ? 'Moved a chat out of its project'
        : 'Moved a chat into a project';
    },
  },
  project_create: {
    icon: Folder,
    preview: projectPreview,
    title: projectTitle('Creating a project', 'Created'),
  },
  project_delete: {
    icon: Folder,
    preview: ({ details }) => {
      if (!details) {
        return undefined;
      }

      return (
        <PreviewList
          items={[
            {
              ...projectItem(details.project),
              meta:
                details.chats === undefined
                  ? 'In Trash'
                  : `${plural(details.chats, 'chat')} in Trash`,
              projectId: undefined,
            },
          ]}
        />
      );
    },
    title: ({ active }) =>
      active ? 'Deleting a project' : 'Moved a project to Trash',
  },
  project_file_add: {
    icon: FileText,
    preview: filePreview,
    title: changedTitle('Adding a project file', 'Added'),
  },
  project_file_delete: {
    icon: FileText,
    preview: filePreview,
    title: changedTitle('Deleting a project file', 'Deleted'),
  },
  project_file_list: {
    icon: FileText,
    preview: ({ details }) =>
      details && (
        <PreviewList
          items={details.files.map(({ id, name }) => ({
            key: String(id),
            label: name,
          }))}
        />
      ),
    summary: ({ details }) => counted(details?.count, 'file'),
    title: ({ active }) =>
      active ? 'Listing project files' : 'Listed project files',
  },
  project_file_read: {
    icon: FileText,
    preview: passagePreview,
    summary: ({ details }) => readRange(details),
    title: fileTitle('Reading a project file', 'Read'),
  },
  project_list: {
    icon: Folder,
    preview: ({ details }) =>
      details && <PreviewList items={details.projects.map(projectItem)} />,
    summary: ({ details }) => counted(details?.count, 'project'),
    title: ({ active }) => (active ? 'Listing projects' : 'Listed projects'),
  },
  project_update: {
    declined: 'Didn’t change a project',
    icon: Folder,
    preview: projectPreview,
    title: projectTitle('Updating a project', 'Updated'),
  },
} satisfies Partial<ToolRenderers>;
