import { useSearch } from '@/components/search/search-provider';
import { LabMark } from '@/components/shared/lab-mark';
import { AccountMenu } from '@/components/sidebar/account-menu';
import { SidebarRow } from '@/components/sidebar/sidebar-row';
import {
  PinnedSection,
  ProjectsSection,
  RecentsSection,
  SharedSection,
} from '@/components/sidebar/sidebar-sections';
import { Dot } from '@/components/ui/dot';
import { Kbd } from '@/components/ui/kbd';
import { LiveMark } from '@/components/ui/live-mark';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import type { User } from '@/lib/data/auth';
import {
  type ListedChat,
  type UnreadChats,
  useConversations,
  useUnreadChats,
} from '@/lib/data/conversations';
import type { PagedList } from '@/lib/data/paged-list';
import { useShortcutKeys } from '@/lib/data/shortcuts';
import { useMoment } from '@/lib/feel/moment';
import { fade, spring } from '@/lib/feel/motion';
import { usePath } from '@/lib/location';
import { pages } from '@/lib/pages';
import { ariaShortcut } from '@/lib/shortcuts';
import { cn } from '@/lib/utils';
import { Link } from '@tanstack/react-router';
import { PanelLeftClose, PanelLeftOpen, Search, SquarePen } from 'lucide-react';
import { AnimatePresence, m } from 'motion/react';
import { type ReactNode, useLayoutEffect, useState } from 'react';

type Side = 'bottom' | 'right';

const railItem =
  'flex size-9 items-center justify-center rounded-lg text-sidebar-foreground transition-colors hover:bg-sidebar-accent';

function RailButton({
  children,
  label,
  onClick,
  shortcut,
  side = 'bottom',
}: {
  children: ReactNode;
  label: string;
  onClick: () => void;
  shortcut?: string[];
  side?: Side;
}) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button
          aria-keyshortcuts={shortcut && ariaShortcut(shortcut)}
          aria-label={label}
          className={railItem}
          onClick={onClick}
          type='button'
        >
          {children}
        </button>
      </TooltipTrigger>
      <TooltipContent side={side}>
        {label}
        {shortcut && <Kbd>{shortcut.join('')}</Kbd>}
      </TooltipContent>
    </Tooltip>
  );
}

function SearchButton({ side }: { side?: Side }) {
  const { openSearch } = useSearch();
  const keys = useShortcutKeys().search;

  return (
    <RailButton label='Search' onClick={openSearch} shortcut={keys} side={side}>
      <Search aria-hidden='true' className='size-4' />
    </RailButton>
  );
}

const navPages = [
  { icon: SquarePen, title: 'New chat', to: '/' },
  ...Object.values(pages),
] as const;

const listedPages = navPages.filter(({ to }) => to !== '/projects');

export type NavPath = (typeof navPages)[number]['to'];

const pageOptions = { exact: true, includeSearch: false };

function RailLink({
  active,
  children,
  label,
  onClick,
  to,
}: {
  active: boolean;
  children: ReactNode;
  label: string;
  onClick: () => void;
  to: NavPath;
}) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Link
          activeOptions={pageOptions}
          aria-label={label}
          className={cn(
            railItem,
            active && 'bg-sidebar-accent text-sidebar-accent-foreground'
          )}
          onClick={onClick}
          to={to}
        >
          {children}
        </Link>
      </TooltipTrigger>
      <TooltipContent side='right'>{label}</TooltipContent>
    </Tooltip>
  );
}

function newestFinish(
  chats: UnreadChats['chats'] | undefined,
  selected: number | undefined
) {
  return (
    chats &&
    (chats.find(({ failure, id }) => id !== selected && !failure)?.finishedAt ??
      '')
  );
}

function RailMark({
  onToggle,
  selected,
}: {
  onToggle: () => void;
  selected: number | undefined;
}) {
  const unread = useUnreadChats();
  const done = useMoment('rail.done');
  const pop = useMoment('rail.attention').on;

  const working = (unread.data?.runs?.length ?? 0) > 0;

  const attention =
    (unread.data?.chats.length ?? 0) + (unread.data?.waiting.length ?? 0) > 0;

  const newest = newestFinish(unread.data?.chats, selected);

  const [seen, setSeen] = useState(newest);
  const [fresh, setFresh] = useState<string>();

  if (seen !== newest) {
    const newer = seen !== undefined && newest !== undefined && newest > seen;

    setSeen(newest);
    setFresh(newer ? newest : undefined);
  }

  const { play } = done;

  useLayoutEffect(() => {
    if (fresh !== undefined) {
      play();
    }
  }, [fresh, play]);

  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button
          aria-label='Expand sidebar'
          className='group/mark relative flex size-9 items-center justify-center rounded-lg transition-colors hover:bg-sidebar-accent'
          onClick={onToggle}
          type='button'
        >
          <LiveMark
            className='size-6 transition-opacity group-hover/mark:opacity-0 group-focus-visible/mark:opacity-0'
            state={done.mark ?? (working ? 'thinking' : 'idle')}
          />
          <PanelLeftOpen
            aria-hidden='true'
            className='absolute size-4 opacity-0 transition-opacity group-hover/mark:opacity-100 group-focus-visible/mark:opacity-100'
          />
          <AnimatePresence initial={false}>
            {attention && (
              <m.span
                animate={{ scale: 1 }}
                className='absolute top-1 right-1 flex'
                initial={pop ? { scale: 0 } : false}
                transition={{
                  ...spring.pop,
                  delay: fresh === undefined ? 0 : 0.74,
                }}
              >
                <Dot tone='attention' />
              </m.span>
            )}
          </AnimatePresence>
        </button>
      </TooltipTrigger>
      <TooltipContent side='right'>Expand sidebar</TooltipContent>
    </Tooltip>
  );
}

function SidebarRail({
  onLeave,
  onToggle,
  selected,
  user,
}: {
  onLeave: (to: NavPath) => void;
  onToggle: () => void;
  selected: number | undefined;
  user: User;
}) {
  const path = usePath();

  return (
    <aside className='flex h-full w-14 flex-col items-center gap-2 bg-sidebar pb-safe-3 text-sidebar-foreground'>
      <div className='-mb-1.5 flex h-12 shrink-0 items-center'>
        <RailMark onToggle={onToggle} selected={selected} />
      </div>
      <SearchButton side='right' />
      {navPages.map(({ icon: Icon, title, to }) => (
        <RailLink
          key={to}
          active={path === to}
          label={title}
          onClick={() => onLeave(to)}
          to={to}
        >
          <Icon aria-hidden='true' className='size-4' />
        </RailLink>
      ))}
      <div className='mt-auto'>
        <AccountMenu compact user={user} />
      </div>
    </aside>
  );
}

export function Sidebar({
  collapsed = false,
  selected,
  onLeave,
  onNavigate,
  onProject,
  onSelect,
  onToggle,
  user,
}: {
  collapsed?: boolean;
  selected: number | undefined;
  onLeave: (to: NavPath) => void;
  onNavigate: (to: NavPath) => void;
  onProject: (id: number) => void;
  onSelect?: () => void;
  onToggle?: () => void;
  user: User;
}) {
  const recents = useConversations();

  const rail = collapsed && onToggle !== undefined;

  return (
    <AnimatePresence initial={false} mode='wait'>
      <m.div
        key={rail ? 'rail' : 'full'}
        animate={{ opacity: 1 }}
        className='h-full bg-sidebar'
        exit={{ opacity: 0 }}
        initial={{ opacity: 0 }}
        transition={fade.fast}
      >
        {rail ? (
          <SidebarRail
            onLeave={onLeave}
            onToggle={onToggle}
            selected={selected}
            user={user}
          />
        ) : (
          <SidebarPanel
            onLeave={onLeave}
            onNavigate={onNavigate}
            onProject={onProject}
            onSelect={onSelect}
            onToggle={onToggle}
            recents={recents}
            selected={selected}
            user={user}
          />
        )}
      </m.div>
    </AnimatePresence>
  );
}

function SidebarPanel({
  onLeave,
  onNavigate,
  onProject,
  onSelect,
  onToggle,
  recents,
  selected,
  user,
}: {
  onLeave: (to: NavPath) => void;
  onNavigate: (to: NavPath) => void;
  onProject: (id: number) => void;
  onSelect?: () => void;
  onToggle: (() => void) | undefined;
  recents: PagedList<ListedChat>;
  selected: number | undefined;
  user: User;
}) {
  const path = usePath();

  return (
    <aside className='flex h-full min-w-52 flex-col gap-4 bg-sidebar px-3 pb-safe-3 text-sidebar-foreground'>
      <div className='-mb-1.5 flex h-12 shrink-0 items-center justify-between px-1'>
        <button
          aria-label='New chat'
          className='flex rounded-md'
          onClick={() => onNavigate('/')}
          type='button'
        >
          <LabMark className='size-6' />
        </button>
        <div className='flex items-center gap-1'>
          <SearchButton />
          {onToggle && (
            <RailButton label='Collapse sidebar' onClick={onToggle}>
              <PanelLeftClose aria-hidden='true' className='size-4' />
            </RailButton>
          )}
        </div>
      </div>
      <ul className='flex flex-col gap-0.5'>
        {listedPages.map(({ icon: Icon, title, to }) => (
          <SidebarRow key={to} asChild selected={path === to}>
            <Link
              activeOptions={pageOptions}
              onClick={() => onLeave(to)}
              to={to}
            >
              <Icon aria-hidden='true' />
              {title}
            </Link>
          </SidebarRow>
        ))}
      </ul>
      <div className='-mx-3 flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-3'>
        <ProjectsSection
          onAll={() => onNavigate('/projects')}
          onProject={onProject}
          onSelect={onSelect}
          selected={selected}
        />
        <PinnedSection onSelect={onSelect} selected={selected} />
        <SharedSection onSelect={onSelect} selected={selected} />
        <RecentsSection
          onSelect={onSelect}
          recents={recents}
          selected={selected}
        />
      </div>
      <AccountMenu user={user} />
    </aside>
  );
}
