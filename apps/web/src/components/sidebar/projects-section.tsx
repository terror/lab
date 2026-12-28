import {
  type ProjectEditing,
  ProjectDialog,
} from '@/components/projects/project-dialog';
import { ProjectFlask } from '@/components/projects/project-flask';
import { ProjectMenu } from '@/components/projects/project-menu';
import { useProjectActivity } from '@/components/projects/project-now';
import { CompactLoadError } from '@/components/shared/load-error';
import {
  ConversationItem,
  indicators,
} from '@/components/sidebar/conversation-item';
import {
  MotionSidebarRow,
  SidebarRow,
  rowAction,
  useRowPresence,
} from '@/components/sidebar/sidebar-row';
import {
  useConversationSummary,
  useConversations,
} from '@/lib/data/conversations';
import { type ListedProject, useProjects } from '@/lib/data/projects';
import { usePath, usePathId } from '@/lib/location';
import { cn } from '@/lib/utils';
import { activityLabels } from '@lab/client/chats';
import { Link } from '@tanstack/react-router';
import { LayoutGrid, Plus } from 'lucide-react';
import { AnimatePresence } from 'motion/react';
import { Fragment, type MouseEvent, useState } from 'react';

import { HeaderButton, SidebarSection } from './sidebar-section';

const PREVIEW = 5;

function ShowMore({ onClick }: { onClick: () => void }) {
  return (
    <SidebarRow asChild className='text-muted-foreground hover:text-foreground'>
      <button onClick={onClick} type='button'>
        Show more
      </button>
    </SidebarRow>
  );
}

function ProjectChats({
  id,
  onProject,
  onSelect,
  selected,
}: {
  id: number;
  onProject: (id: number) => void;
  onSelect?: () => void;
  selected: number | undefined;
}) {
  const chats = useConversations({ project: id });

  if (chats.status === 'failed') {
    return (
      <CompactLoadError
        className='pl-8'
        onRetry={chats.retry}
        subject='chats'
      />
    );
  }

  if (chats.status !== 'ready') {
    return null;
  }

  const { items, next } = chats;

  return (
    <ul className='flex flex-col gap-0.5 pl-6'>
      <AnimatePresence initial={false}>
        {items.slice(0, PREVIEW).map((conversation) => (
          <ConversationItem
            key={conversation.id}
            conversation={conversation}
            onSelect={onSelect}
            selected={conversation.id === selected}
          />
        ))}
      </AnimatePresence>
      {(items.length > PREVIEW || next.status !== 'none') && (
        <ShowMore onClick={() => onProject(id)} />
      )}
    </ul>
  );
}

function ProjectRow({
  expanded,
  onRename,
  onSelect,
  page,
  project,
}: {
  expanded: boolean;
  onRename: () => void;
  onSelect: (event: MouseEvent) => void;
  page: boolean;
  project: ListedProject;
}) {
  const presence = useRowPresence();
  const current = useProjectActivity(project.id);

  const activity = expanded ? 'idle' : current;

  const indicator = indicators[activity];

  return (
    <MotionSidebarRow
      {...presence}
      actions={
        <ProjectMenu
          className={rowAction}
          onRename={onRename}
          project={project}
        />
      }
      asChild
      className={cn(indicator?.attention && 'font-medium')}
      selected={page}
      status={indicator?.mark}
    >
      <Link
        aria-current={page ? 'page' : undefined}
        aria-expanded={page ? expanded : undefined}
        data-project-row={project.id}
        onClick={onSelect}
        params={{ projectId: project.id }}
        to='/projects/$projectId'
      >
        <ProjectFlask project={project} />
        <span className='truncate'>{project.name}</span>
        {indicator && (
          <span className='sr-only'>{activityLabels[activity]}</span>
        )}
      </Link>
    </MotionSidebarRow>
  );
}

export function ProjectsSection({
  onAll,
  onProject,
  onSelect,
  selected,
}: {
  onAll: () => void;
  onProject: (id: number) => void;
  onSelect?: () => void;
  selected: number | undefined;
}) {
  const path = usePath();
  const projects = useProjects();
  const summary = useConversationSummary(selected);

  const [expanded, setExpanded] = useState(false);
  const [editing, setEditing] = useState<ProjectEditing>();
  const [closed, setClosed] = useState<number>();

  const projectId = usePathId('projects');

  const [previous, setPrevious] = useState<number>();

  const open =
    selected !== undefined && summary.isPending
      ? previous
      : (projectId ?? summary.data?.projectId ?? undefined);

  if (open !== previous) {
    setPrevious(open);
    setClosed(undefined);
  }

  const showing = closed === open ? undefined : open;

  const select = (event: MouseEvent, id: number) => {
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) {
      return;
    }

    if (path !== `/projects/${id}`) {
      setClosed(undefined);
      onSelect?.();
      return;
    }

    event.preventDefault();
    setClosed(closed === open ? undefined : open);
  };

  const all = projects.data?.projects ?? [];

  const shown = expanded
    ? all
    : all.filter((project, index) => index < PREVIEW || project.id === open);

  return (
    <>
      <SidebarSection
        actions={
          <>
            <HeaderButton
              className='ml-auto'
              label='All projects'
              onClick={onAll}
            >
              <LayoutGrid aria-hidden='true' className='size-3.5' />
            </HeaderButton>
            <HeaderButton
              label='New project'
              onClick={() => setEditing({ kind: 'new' })}
            >
              <Plus aria-hidden='true' className='size-3.5' />
            </HeaderButton>
          </>
        }
        collapsible={all.length > 0}
        label='Projects'
        storageKey='projects-collapsed'
        subject='projects'
        title='Projects'
      >
        {projects.isLoadingError && (
          <CompactLoadError
            className='pl-2'
            onRetry={() => projects.refetch()}
            subject='projects'
          />
        )}
        <ul className='flex flex-col gap-0.5'>
          <AnimatePresence initial={false}>
            {shown.map((project) => (
              <Fragment key={project.id}>
                <ProjectRow
                  expanded={project.id === showing}
                  onRename={() => setEditing({ kind: 'rename', project })}
                  onSelect={(event) => select(event, project.id)}
                  page={path === `/projects/${project.id}`}
                  project={project}
                />
                {project.id === showing && (
                  <li>
                    <ProjectChats
                      id={project.id}
                      onProject={onProject}
                      onSelect={onSelect}
                      selected={selected}
                    />
                  </li>
                )}
              </Fragment>
            ))}
          </AnimatePresence>
          {!expanded && all.length > shown.length && (
            <ShowMore onClick={() => setExpanded(true)} />
          )}
        </ul>
      </SidebarSection>
      <ProjectDialog
        editing={editing}
        onClose={() => setEditing(undefined)}
        onCreated={(project) => onProject(project.id)}
      />
    </>
  );
}
