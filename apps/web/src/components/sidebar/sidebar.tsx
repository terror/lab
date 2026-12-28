import type { User } from '@/lib/data/auth';
import { useConversations } from '@/lib/data/conversations';
import { fade } from '@/lib/feel/motion';
import { AnimatePresence, m } from 'motion/react';

import type { NavPath } from './nav-pages';
import { SidebarPanel } from './sidebar-panel';
import { SidebarRail } from './sidebar-rail';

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
