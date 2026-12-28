import { AccountMenu } from '@/components/sidebar/account-menu';
import { Dot } from '@/components/ui/dot';
import { LiveMark } from '@/components/ui/live-mark';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import type { User } from '@/lib/data/auth';
import { type UnreadChats, useUnreadChats } from '@/lib/data/conversations';
import { useMoment } from '@/lib/feel/moment';
import { spring } from '@/lib/feel/motion';
import { usePath } from '@/lib/location';
import { cn } from '@/lib/utils';
import { Link } from '@tanstack/react-router';
import { PanelLeftOpen } from 'lucide-react';
import { AnimatePresence, m } from 'motion/react';
import { type ReactNode, useLayoutEffect, useState } from 'react';

import { type NavPath, navPages, pageOptions } from './nav-pages';
import { SearchButton, railItem } from './rail-button';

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

export function SidebarRail({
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
