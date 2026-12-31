import { MobileChatHeader } from '@/components/chat/chat-header';
import { useSearch } from '@/components/search/search-provider';
import type { NavPath } from '@/components/sidebar/nav-pages';
import { Sidebar } from '@/components/sidebar/sidebar';
import { Button } from '@/components/ui/button';
import {
  ResizableHandle,
  ResizablePanel,
  ResizablePanelGroup,
} from '@/components/ui/resizable';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetSwipeArea,
  SheetTitle,
} from '@/components/ui/sheet';
import { appSeed } from '@/lib/data/artifact-ids';
import { useArtifact } from '@/lib/data/artifacts';
import { type User, useUser } from '@/lib/data/auth';
import { focusNewChat } from '@/lib/data/capabilities';
import { useChatDocument } from '@/lib/data/chat-documents';
import { useChatTitle } from '@/lib/data/chat-title';
import { useProjects } from '@/lib/data/projects';
import { useTimezoneReport } from '@/lib/data/schedules';
import { useDocumentTitle } from '@/lib/feel/title';
import {
  useCloseOnLeave,
  useCurrentPath,
  usePathId,
  useShownPath,
  useSkipClosed,
} from '@/lib/location';
import { useMediaQuery } from '@/lib/media';
import { pages } from '@/lib/pages';
import { usePersistentState } from '@/lib/storage';
import { cn } from '@/lib/utils';
import { conversationTitle } from '@lab/protocol/chats';
import { Outlet, useNavigate, useParams } from '@tanstack/react-router';
import { PanelLeft, Search, SquarePen } from 'lucide-react';
import { useRef, useState } from 'react';
import { type Layout, usePanelRef } from 'react-resizable-panels';
import { z } from 'zod';

const layoutSchema = z.record(z.string(), z.number()).optional();

const widthSchema = z.number();

const SIDEBAR_WIDTH = 300;

const SIDEBAR_ANIMATION_MS = 300;

function Content() {
  return (
    <main className='flex h-full min-h-0 min-w-0 flex-1 flex-col overflow-hidden bg-background'>
      <div
        key={useShownPath()}
        className='flex min-h-0 flex-1 view-page flex-col bg-background'
      >
        <Outlet />
      </div>
    </main>
  );
}

function useNavigation() {
  const currentPath = useCurrentPath();
  const navigate = useNavigate();

  const leaveTo = (to: NavPath) => {
    if (to === '/' && currentPath() === '/') {
      focusNewChat();
    }
  };

  return {
    leaveTo,
    navigateTo: (to: NavPath) => {
      leaveTo(to);
      void navigate({ to });
    },
    openProject: (id: number) => {
      void navigate({
        params: { projectId: id },
        to: '/projects/$projectId',
      });
    },
  };
}

function WorkspaceLayout({
  desktop,
  selected,
  user,
}: {
  desktop: boolean;
  selected: number | undefined;
  user: User;
}) {
  const { leaveTo, navigateTo, openProject } = useNavigation();
  const group = useRef<HTMLDivElement>(null);
  const panel = usePanelRef();
  const [collapsed, setCollapsed] = useState(false);
  const [animating, setAnimating] = useState(false);

  const [layout, setLayout] = usePersistentState(
    'layout',
    layoutSchema,
    undefined
  );

  const [width, setWidth] = usePersistentState(
    'sidebar-width',
    widthSchema,
    SIDEBAR_WIDTH
  );

  const [open, setOpen] = useState(false);

  useCloseOnLeave(open, () => setOpen(false));

  const keep = (next: Layout) => {
    if (next.sidebar === undefined) {
      return;
    }

    setLayout(next);

    if (group.current && panel.current?.isCollapsed() === false) {
      setWidth(Math.round((next.sidebar / 100) * group.current.offsetWidth));
    }
  };

  const toggle = () => {
    setAnimating(true);

    if (panel.current?.isCollapsed()) {
      panel.current.resize(width);
    } else {
      panel.current?.collapse();
    }

    window.setTimeout(() => setAnimating(false), SIDEBAR_ANIMATION_MS);
  };

  return (
    <Sheet onOpenChange={desktop ? undefined : setOpen} open={open && !desktop}>
      <SheetSwipeArea
        className={cn(
          'flex h-full flex-col pt-safe px-safe',
          desktop && 'bg-sidebar'
        )}
      >
        {!desktop && (
          <MobileHeader
            onMenu={() => setOpen(true)}
            onNewChat={() => navigateTo('/')}
          />
        )}
        <ResizablePanelGroup
          className={cn(
            'min-h-0 flex-1 max-md:touch-auto!',
            animating &&
              '[&>[data-panel]]:transition-all [&>[data-panel]]:duration-300 [&>[data-panel]]:ease-out motion-reduce:[&>[data-panel]]:transition-none'
          )}
          defaultLayout={layout}
          elementRef={group}
          onLayoutChanged={keep}
          orientation='horizontal'
        >
          {desktop && (
            <>
              <ResizablePanel
                className='overflow-hidden!'
                collapsedSize={56}
                collapsible
                defaultSize={SIDEBAR_WIDTH}
                groupResizeBehavior='preserve-pixel-size'
                id='sidebar'
                maxSize={480}
                minSize={200}
                onResize={() =>
                  setCollapsed(panel.current?.isCollapsed() ?? false)
                }
                panelRef={panel}
              >
                <Sidebar
                  collapsed={collapsed}
                  selected={selected}
                  onLeave={leaveTo}
                  onNavigate={navigateTo}
                  onProject={openProject}
                  onToggle={toggle}
                  user={user}
                />
              </ResizablePanel>
              <ResizableHandle className='bg-transparent' />
            </>
          )}
          <ResizablePanel
            className='max-md:touch-auto!'
            id='main'
            minSize='40%'
          >
            <Content />
          </ResizablePanel>
        </ResizablePanelGroup>
      </SheetSwipeArea>
      <SheetContent
        className='w-72 bg-sidebar p-0 pt-safe'
        showCloseButton={false}
        side='left'
      >
        <SheetTitle className='sr-only'>Menu</SheetTitle>
        <SheetDescription className='sr-only'>
          Your chats and account
        </SheetDescription>
        <Sidebar
          selected={selected}
          onLeave={(to) => {
            setOpen(false);
            leaveTo(to);
          }}
          onNavigate={(to) => {
            setOpen(false);
            navigateTo(to);
          }}
          onProject={(id) => {
            setOpen(false);
            openProject(id);
          }}
          onSelect={() => setOpen(false)}
          user={user}
        />
      </SheetContent>
    </Sheet>
  );
}

function MobileHeader({
  onMenu,
  onNewChat,
}: {
  onMenu: () => void;
  onNewChat: () => void;
}) {
  const { openSearch } = useSearch();

  const { id: shown } = useParams({ strict: false });

  const title = usePageTitle();
  const home = useShownPath() === '/';

  return (
    <header className='view-header flex items-center gap-1 px-2 py-2 pointer-coarse:gap-3'>
      <Button
        aria-label='Open menu'
        onClick={onMenu}
        size='icon'
        variant='ghost'
      >
        <PanelLeft aria-hidden='true' />
      </Button>
      {shown === undefined ? (
        <span className='min-w-0 flex-1 truncate text-center text-sm font-medium'>
          {!home && title}
        </span>
      ) : (
        <MobileChatHeader key={shown} id={shown} />
      )}
      <Button
        aria-label='Search'
        onClick={openSearch}
        size='icon'
        variant='ghost'
      >
        <Search aria-hidden='true' />
      </Button>
      <Button
        aria-label='New chat'
        onClick={onNewChat}
        size='icon'
        variant='ghost'
      >
        <SquarePen aria-hidden='true' />
      </Button>
    </header>
  );
}

function usePageTitle() {
  const path = useShownPath();
  const { artifactId, conversationId, id, projectId, uploadId } = useParams({
    strict: false,
  });
  const chatTitle = useChatTitle(id);
  const projects = useProjects();
  const app = useArtifact(conversationId, artifactId);
  const file = useChatDocument(
    uploadId === undefined ? undefined : conversationId,
    uploadId
  );

  const project = projects.data?.projects.find(
    (listed) => listed.id === projectId
  );

  const chat =
    chatTitle === undefined ? undefined : conversationTitle(chatTitle);

  const page = Object.values(pages).find(({ to }) => to === path);

  return (
    page?.title ??
    project?.name ??
    app.data?.title ??
    file.data?.name ??
    chat ??
    'Lab'
  );
}

function useTab() {
  const title = usePageTitle();
  const { artifactId, conversationId } = useParams({ strict: false });
  const app = useArtifact(conversationId, artifactId);

  if (!app.data || conversationId === undefined || artifactId === undefined) {
    return { title };
  }

  return {
    seed: appSeed(conversationId, artifactId),
    title: `${title} · Lab`,
  };
}

export function Workspace() {
  const user = useUser();
  const selected = usePathId('c');
  const desktop = useMediaQuery('(min-width: 768px)');

  useTimezoneReport();
  useSkipClosed();

  const tab = useTab();

  useDocumentTitle(tab.title, tab.seed);

  return (
    <div className='fill-visible view-screen'>
      <WorkspaceLayout desktop={desktop} selected={selected} user={user} />
    </div>
  );
}
