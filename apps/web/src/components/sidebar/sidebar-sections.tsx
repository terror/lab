import { NewSharedChat } from '@/components/chat/chat-people';
import {
  type ProjectEditing,
  ProjectDialog,
} from '@/components/projects/project-dialog';
import { ProjectFlask } from '@/components/projects/project-flask';
import { ProjectMenu } from '@/components/projects/project-menu';
import { useProjectActivity } from '@/components/projects/project-now';
import { CompactLoadError } from '@/components/shared/load-error';
import { MorePages } from '@/components/shared/load-more';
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
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import {
  type ListedChat,
  useConversationSummary,
  useConversations,
  usePinnedConversations,
} from '@/lib/data/conversations';
import { type PagedList, loadedItems } from '@/lib/data/paged-list';
import { usePreference } from '@/lib/data/preferences';
import { type ListedProject, useProjects } from '@/lib/data/projects';
import { useSharedChats, useWorkspacePeople } from '@/lib/data/sharing';
import { usePath, usePathId } from '@/lib/location';
import { usePersistentState } from '@/lib/storage';
import { cn } from '@/lib/utils';
import { activityLabels, chatSorts } from '@lab/client/chats';
import { Link } from '@tanstack/react-router';
import { ArrowDownUp, ChevronDown, LayoutGrid, Plus } from 'lucide-react';
import { AnimatePresence } from 'motion/react';
import {
  type ComponentProps,
  Fragment,
  type MouseEvent,
  type ReactNode,
  useId,
  useState,
} from 'react';
import { z } from 'zod';

const collapsedSchema = z.boolean();

function HeaderButton({
  className,
  label,
  ...props
}: ComponentProps<'button'> & { label: string }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button
          aria-label={label}
          className={cn(
            'flex size-6 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-sidebar-accent hover:text-foreground',
            className
          )}
          type='button'
          {...props}
        />
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  );
}

function SidebarSection({
  actions,
  children,
  collapsible = true,
  header = true,
  label,
  storageKey,
  subject,
  title,
}: {
  actions?: ReactNode;
  children: ReactNode;
  collapsible?: boolean;
  header?: boolean;
  label: string;
  storageKey: string;
  subject: string;
  title: string;
}) {
  const list = useId();

  const [collapsed, setCollapsed] = usePersistentState(
    storageKey,
    collapsedSchema,
    false
  );

  return (
    <div className='flex flex-col gap-1'>
      {header && (
        <div className='sticky top-0 z-10 flex items-center gap-1 bg-sidebar px-2'>
          <h2 className='text-xs font-medium text-muted-foreground'>{title}</h2>
          {collapsible && (
            <HeaderButton
              aria-controls={list}
              aria-expanded={!collapsed}
              label={collapsed ? `Show ${subject}` : `Hide ${subject}`}
              onClick={() => setCollapsed(!collapsed)}
            >
              <ChevronDown
                aria-hidden='true'
                className={cn(
                  'size-3.5 transition-transform',
                  collapsed && '-rotate-90'
                )}
              />
            </HeaderButton>
          )}
          {actions}
        </div>
      )}
      <nav aria-label={label} hidden={collapsible && collapsed} id={list}>
        {children}
      </nav>
    </div>
  );
}

function SortMenu() {
  const [sort, setSort] = usePreference('chatSort');

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <HeaderButton className='ml-auto' label='Sort chats'>
          <ArrowDownUp aria-hidden='true' className='size-3.5' />
        </HeaderButton>
      </DropdownMenuTrigger>
      <DropdownMenuContent align='end' className='min-w-44'>
        <DropdownMenuLabel>Sort by</DropdownMenuLabel>
        <DropdownMenuRadioGroup
          onValueChange={(value) => {
            const choice = chatSorts.find(
              (candidate) => candidate.value === value
            );

            if (choice) {
              setSort(choice.value);
            }
          }}
          value={sort}
        >
          {chatSorts.map(({ label, value }) => (
            <DropdownMenuRadioItem key={value} value={value}>
              {label}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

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

export function PinnedSection({
  onSelect,
  selected,
}: {
  onSelect?: () => void;
  selected: number | undefined;
}) {
  const pinned = usePinnedConversations();

  if (pinned.status === 'failed') {
    return (
      <CompactLoadError
        className='pl-2'
        onRetry={pinned.retry}
        subject='pinned chats'
      />
    );
  }

  const chats = loadedItems(pinned);

  if (chats.length === 0) {
    return null;
  }

  return (
    <SidebarSection
      actions={<SortMenu />}
      label='Pinned chats'
      storageKey='pinned-collapsed'
      subject='pinned chats'
      title='Pinned'
    >
      <ul className='flex flex-col gap-0.5'>
        <AnimatePresence initial={false}>
          {chats.map((conversation) => (
            <ConversationItem
              key={conversation.id}
              conversation={conversation}
              onSelect={onSelect}
              selected={conversation.id === selected}
            />
          ))}
        </AnimatePresence>
      </ul>
      <MorePages className='pl-2' list={pinned} subject='more pinned chats' />
    </SidebarSection>
  );
}

export function SharedSection({
  onSelect,
  selected,
}: {
  onSelect?: () => void;
  selected: number | undefined;
}) {
  const shared = useSharedChats();
  const people = useWorkspacePeople();

  const [starting, setStarting] = useState(false);

  const chats = shared.data?.chats ?? [];
  const inviting = (people.data?.people ?? []).length > 0;

  if (shared.isLoadingError) {
    return (
      <CompactLoadError
        className='pl-2'
        onRetry={() => shared.refetch()}
        subject='shared chats'
      />
    );
  }

  if (chats.length === 0 && !inviting) {
    return null;
  }

  return (
    <>
      <SidebarSection
        actions={
          inviting && (
            <HeaderButton
              className='ml-auto'
              label='New shared chat'
              onClick={() => setStarting(true)}
            >
              <Plus aria-hidden='true' className='size-3.5' />
            </HeaderButton>
          )
        }
        collapsible={chats.length > 0}
        label='Shared chats'
        storageKey='shared-collapsed'
        subject='shared chats'
        title='Shared'
      >
        <ul className='flex flex-col gap-0.5'>
          <AnimatePresence initial={false}>
            {chats.map((chat) => (
              <ConversationItem
                key={chat.id}
                conversation={{ ...chat, pinned: false, projectId: null }}
                onSelect={onSelect}
                selected={chat.id === selected}
              />
            ))}
          </AnimatePresence>
        </ul>
      </SidebarSection>
      <NewSharedChat
        onClose={() => setStarting(false)}
        onContinue={onSelect}
        open={starting}
      />
    </>
  );
}

export function RecentsSection({
  onSelect,
  recents,
  selected,
}: {
  onSelect?: () => void;
  recents: PagedList<ListedChat>;
  selected: number | undefined;
}) {
  return (
    <SidebarSection
      actions={<SortMenu />}
      header={recents.status === 'failed' || loadedItems(recents).length > 0}
      label='Chats'
      storageKey='recents-collapsed'
      subject='chats'
      title='Recents'
    >
      {recents.status === 'failed' && (
        <CompactLoadError
          className='pl-2'
          onRetry={recents.retry}
          subject='chats'
        />
      )}
      <ul className='flex flex-col gap-0.5'>
        {recents.status === 'ready' && (
          <AnimatePresence initial={false}>
            {recents.items.map((conversation) => (
              <ConversationItem
                key={conversation.id}
                conversation={conversation}
                onSelect={onSelect}
                selected={conversation.id === selected}
              />
            ))}
          </AnimatePresence>
        )}
      </ul>
      <MorePages className='pl-2' list={recents} subject='more chats' />
    </SidebarSection>
  );
}
