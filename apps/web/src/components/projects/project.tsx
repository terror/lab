import { AppLink } from '@/components/artifacts/artifact-apps';
import { StartComposer } from '@/components/composer/start-composer';
import {
  type ProjectEditing,
  ProjectDialog,
} from '@/components/projects/project-dialog';
import { ProjectHeader } from '@/components/projects/project-header';
import { ProjectNow, useProjectNow } from '@/components/projects/project-now';
import { FileDrop } from '@/components/shared/file-drop';
import { LoadError } from '@/components/shared/load-error';
import { MorePages } from '@/components/shared/load-more';
import { Unavailable } from '@/components/shared/unavailable';
import { ConversationItem } from '@/components/sidebar/conversation-item';
import { EmptyState } from '@/components/ui/empty-state';
import { ListSkeleton } from '@/components/ui/list-row';
import { Page } from '@/components/ui/page';
import { SectionHeading } from '@/components/ui/section-heading';
import { Skeleton } from '@/components/ui/skeleton';
import { usePins } from '@/lib/data/app-pins';
import { type ListedChat, useConversations } from '@/lib/data/conversations';
import { useNote } from '@/lib/data/hints';
import { type PagedList, loadedItems } from '@/lib/data/paged-list';
import { useAddProjectFiles } from '@/lib/data/project-files';
import { useProject } from '@/lib/data/projects';
import { emptyCopy } from '@/lib/feel/voice';
import { assertNever } from '@lab/protocol/assert';
import { useParams } from '@tanstack/react-router';
import { useState } from 'react';

function ProjectComposer({ id, name }: { id: number; name: string }) {
  return (
    <StartComposer
      draft={`project:${id}`}
      placeholder={`New chat in ${name}`}
      projectId={id}
    />
  );
}

function ProjectChatList({
  chats,
  earlier,
}: {
  chats: PagedList<ListedChat>;
  earlier: ListedChat[];
}) {
  const emptyState = emptyCopy('project');

  switch (chats.status) {
    case 'failed':
      return <LoadError onRetry={chats.retry} subject='chats' />;
    case 'loading':
      return <ListSkeleton />;
    case 'ready':
      if (chats.items.length === 0) {
        return <EmptyState {...emptyState} />;
      }

      return (
        <nav aria-label='Project chats' className='-mx-2'>
          <ul className='flex flex-col gap-1'>
            {earlier.map((chat) => (
              <ConversationItem
                key={chat.id}
                conversation={chat}
                selected={false}
              />
            ))}
          </ul>
          <MorePages className='pl-2' list={chats} subject='more chats' />
        </nav>
      );
    default:
      return assertNever(chats);
  }
}

function ProjectChats({ id, instructed }: { id: number; instructed: boolean }) {
  const chats = useConversations({ project: id });
  const now = useProjectNow(id);

  const listed = new Set(
    [...now.chats, ...now.runs, ...now.waiting].map((chat) => chat.id)
  );

  const loaded = loadedItems(chats);
  const earlier = loaded.filter((chat) => !listed.has(chat.id));

  const more = chats.status === 'ready' && chats.next.status !== 'none';

  useNote('project', !instructed && loaded.length >= 3);

  if (listed.size > 0 && earlier.length === 0 && !more) {
    return null;
  }

  return (
    <section className='flex flex-col gap-2'>
      <SectionHeading>Chats</SectionHeading>
      <ProjectChatList chats={chats} earlier={earlier} />
    </section>
  );
}

function ProjectApps({ id }: { id: number }) {
  const apps = usePins(id);

  if ((apps.data?.length ?? 0) === 0) {
    return null;
  }

  return (
    <section className='flex flex-col gap-2'>
      <SectionHeading>Apps</SectionHeading>
      <nav aria-label='Project apps' className='-mx-2'>
        <ul className='flex flex-col gap-1'>
          {apps.data?.map((app) => (
            <AppLink
              key={`${app.conversationId}/${app.artifactId}`}
              app={app}
            />
          ))}
        </ul>
      </nav>
    </section>
  );
}

function ProjectSkeleton() {
  return (
    <div aria-busy='true' className='flex flex-col gap-8'>
      <Skeleton className='h-8 w-1/3' />
      <Skeleton className='h-24 rounded-card' />
      <ListSkeleton />
    </div>
  );
}

function ProjectPage({ id }: { id: number }) {
  const project = useProject(id);
  const uploads = useAddProjectFiles(id);

  const [editing, setEditing] = useState<ProjectEditing>();

  if (project.isSuccess && !project.data) {
    return <Unavailable subject='project' />;
  }

  const current = project.data;

  return (
    <FileDrop label='Drop to add to this project' onFiles={uploads.add}>
      <div className='min-h-0 flex-1 overflow-y-auto'>
        <Page>
          {project.isPending && <ProjectSkeleton />}
          {project.isLoadingError && (
            <LoadError
              onRetry={() => project.refetch()}
              subject='this project'
            />
          )}
          {current && (
            <>
              <ProjectHeader
                onRename={() =>
                  setEditing({ kind: 'rename', project: current })
                }
                project={current}
                uploads={uploads}
              />
              <ProjectComposer id={id} name={current.name} />
              <ProjectNow id={id} />
              <ProjectApps id={id} />
              <ProjectChats
                id={id}
                instructed={current.instructions.trim() !== ''}
              />
            </>
          )}
        </Page>
        <ProjectDialog
          editing={editing}
          onClose={() => setEditing(undefined)}
        />
      </div>
    </FileDrop>
  );
}

export function Project() {
  const { projectId } = useParams({ from: '/chat/projects/$projectId' });

  return <ProjectPage key={projectId} id={projectId} />;
}
