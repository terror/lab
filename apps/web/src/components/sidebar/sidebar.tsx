import type { User } from '@/lib/data/auth';
import { useConversations } from '@/lib/data/conversations';
import { fade } from '@/lib/feel/motion';
import { AnimatePresence, m } from 'motion/react';

import { SidebarPanel } from './sidebar-panel';
import { SidebarRail } from './sidebar-rail';

export function Sidebar({
  collapsed = false,
  selected,
  onSearch,
  onToggle,
  user,
}: {
  collapsed?: boolean;
  selected: number | undefined;
  onSearch?: () => void;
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
          <SidebarRail onToggle={onToggle} selected={selected} user={user} />
        ) : (
          <SidebarPanel
            onSearch={onSearch}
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
