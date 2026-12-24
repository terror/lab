import { AppLink } from '@/components/artifacts/artifact-apps';
import { StartComposer } from '@/components/composer/start-composer';
import {
  type ProjectEditing,
  ProjectDialog,
} from '@/components/projects/project-dialog';
import { ProjectFiles } from '@/components/projects/project-files';
import { ProjectFlask } from '@/components/projects/project-flask';
import { ProjectInstructions } from '@/components/projects/project-instructions';
import { ProjectMenu } from '@/components/projects/project-menu';
import { ProjectNow, useProjectNow } from '@/components/projects/project-now';
import { MemoryList } from '@/components/settings/memory-list';
import { LoadError } from '@/components/shared/load-error';
import { LoadMore } from '@/components/shared/load-more';
import { Unavailable } from '@/components/shared/unavailable';
import { ConversationItem } from '@/components/sidebar/conversation-item';
import { buttonVariants } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { ListSkeleton } from '@/components/ui/list-row';
import { Page, PageHeader } from '@/components/ui/page';
import { SectionHeading } from '@/components/ui/section-heading';
import { Skeleton } from '@/components/ui/skeleton';
import { usePins } from '@/lib/data/artifacts';
import { useConversations } from '@/lib/data/conversations';
import { useNote } from '@/lib/data/hints';
import { useProjectMemories } from '@/lib/data/memory';
import { type Project as ProjectRecord, useProject } from '@/lib/data/projects';
import { emptyCopy } from '@/lib/feel/voice';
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
  chats: ReturnType<typeof useConversations>;
  earlier: NonNullable<ReturnType<typeof useConversations>['data']>;
}) {
  const emptyState = emptyCopy('project');

  if (chats.isPending) {
    return <ListSkeleton />;
  }

  if (chats.isLoadingError) {
    return <LoadError onRetry={() => chats.refetch()} subject='chats' />;
  }

  if (chats.data?.length === 0) {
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
      {chats.hasNextPage && !chats.isFetchingNextPage && (
        <LoadMore onLoadMore={() => void chats.fetchNextPage()} />
      )}
    </nav>
  );
}

function ProjectChats({ id, instructed }: { id: number; instructed: boolean }) {
  const chats = useConversations({ project: id });
  const now = useProjectNow(id);

  const listed = new Set(
    [...now.chats, ...now.runs, ...now.waiting].map((chat) => chat.id)
  );

  const earlier = chats.data?.filter((chat) => !listed.has(chat.id)) ?? [];

  useNote('project', !instructed && (chats.data?.length ?? 0) >= 3);

  if (listed.size > 0 && earlier.length === 0 && !chats.hasNextPage) {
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

function ProjectMemories({ id }: { id: number }) {
  const memories = useProjectMemories(id);

  if (!memories.data) {
    return null;
  }

  return (
    <section className='flex flex-col gap-1'>
      <SectionHeading>Memories</SectionHeading>
      {memories.data.length === 0 && (
        <p className='text-sm text-muted-foreground'>
          Lab adds these as you chat.
        </p>
      )}
      <MemoryList inProject memories={memories.data} />
    </section>
  );
}

function ProjectKnowledge({ project }: { project: ProjectRecord }) {
  return (
    <aside
      aria-label='What Lab knows'
      className='order-2 flex min-w-0 flex-col gap-6 @3xl:w-60 @3xl:shrink-0'
    >
      <div className='flex flex-col gap-0.5'>
        <h2 className='text-sm font-semibold'>What Lab knows</h2>
        <p className='text-sm text-muted-foreground'>
          Used in every chat in this project.
        </p>
      </div>
      <ProjectInstructions project={project} />
      <ProjectFiles projectId={project.id} />
      <ProjectMemories id={project.id} />
    </aside>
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

export function Project() {
  const id = Number(useParams({ from: '/chat/projects/$projectId' }).projectId);

  const project = useProject(id);

  const [editing, setEditing] = useState<ProjectEditing>();

  if (project.isSuccess && !project.data) {
    return <Unavailable subject='project' />;
  }

  const current = project.data;

  return (
    <div className='@container min-h-0 flex-1 overflow-y-auto'>
      <Page className='@3xl:max-w-5xl'>
        {project.isPending && <ProjectSkeleton />}
        {project.isLoadingError && (
          <LoadError onRetry={() => project.refetch()} subject='this project' />
        )}
        {current && (
          <>
            <PageHeader
              actions={
                <ProjectMenu
                  className={buttonVariants({ size: 'icon', variant: 'quiet' })}
                  onRename={() =>
                    setEditing({ kind: 'rename', project: current })
                  }
                  project={current}
                />
              }
              title={
                <span className='flex items-center gap-3'>
                  <ProjectFlask className='size-7' project={current} />
                  <span className='min-w-0 wrap-anywhere'>{current.name}</span>
                </span>
              }
            />
            <div className='flex flex-col gap-8 @3xl:flex-row @3xl:gap-10'>
              <div className='contents @3xl:flex @3xl:min-w-0 @3xl:flex-1 @3xl:flex-col @3xl:gap-8'>
                <div className='order-1'>
                  <ProjectComposer id={id} name={current.name} />
                </div>
                <div className='order-3 flex flex-col gap-8'>
                  <ProjectNow id={id} />
                  <ProjectApps id={id} />
                  <ProjectChats
                    id={id}
                    instructed={current.instructions.trim() !== ''}
                  />
                </div>
              </div>
              <ProjectKnowledge project={current} />
            </div>
          </>
        )}
      </Page>
      <ProjectDialog editing={editing} onClose={() => setEditing(undefined)} />
    </div>
  );
}
