import { AccountMenu } from '@/components/sidebar/account-menu';
import { LabMark } from '@/components/ui/lab-mark';
import { SidebarRow } from '@/components/ui/sidebar-row';
import type { User } from '@/lib/data/auth';
import type { ListedChat } from '@/lib/data/conversations';
import type { PagedList } from '@/lib/data/paged-list';
import { usePath } from '@/lib/location';
import { Link } from '@tanstack/react-router';
import { PanelLeftClose } from 'lucide-react';

import { type NavPath, listedPages, pageOptions } from './nav-pages';
import { PinnedSection } from './pinned-section';
import { ProjectsSection } from './projects-section';
import { RailButton, SearchButton } from './rail-button';
import { RecentsSection } from './recents-section';
import { SharedSection } from './shared-section';

export function SidebarPanel({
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
          className='hit-area relative flex rounded-md'
          onClick={() => onNavigate('/')}
          type='button'
        >
          <LabMark className='size-6' />
        </button>
        <div className='flex items-center gap-1'>
          <SearchButton onOpen={onSelect} />
          {onToggle && (
            <RailButton label='Collapse sidebar' onClick={onToggle}>
              <PanelLeftClose aria-hidden='true' className='size-4' />
            </RailButton>
          )}
        </div>
      </div>
      <div className='-mx-3 flex min-h-0 flex-1 flex-col gap-4 px-3 phone:overflow-y-auto'>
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
        <div className='-mx-3 flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-3 phone:flex-none phone:overflow-visible'>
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
      </div>
      <AccountMenu user={user} />
    </aside>
  );
}
