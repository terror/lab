import { Appearance } from '@/components/settings/appearance';
import { Computer } from '@/components/settings/computer';
import {
  BackToConnectors,
  ConnectorPage,
  useBackToConnectors,
} from '@/components/settings/connector-page';
import { Connectors } from '@/components/settings/connectors';
import { Labs } from '@/components/settings/labs';
import { Memory } from '@/components/settings/memory';
import { Notifications } from '@/components/settings/notifications';
import { Profile } from '@/components/settings/profile';
import { Providers } from '@/components/settings/providers';
import { Shortcuts } from '@/components/settings/shortcuts';
import { Skills } from '@/components/settings/skills';
import { Trash } from '@/components/settings/trash';
import { UsagePanel } from '@/components/settings/usage';
import { Workspace } from '@/components/settings/workspace';
import { Button } from '@/components/ui/button';
import { ListRow } from '@/components/ui/list-row';
import { Page, PageHeader } from '@/components/ui/page';
import { SwipeBack } from '@/components/ui/swipe-back';
import {
  openingSection,
  settingsIcons,
  settingsSearchSchema,
  useSettingsGroups,
} from '@/lib/data/settings';
import { type SettingsSection, settingsLabels } from '@/lib/data/settings';
import { skipTransition } from '@/lib/feel/page-transition';
import { useDocumentTitle } from '@/lib/feel/title';
import { useMediaQuery } from '@/lib/media';
import { inHomeScreenApp } from '@/lib/native';
import { cn } from '@/lib/utils';
import {
  Link,
  useLocation,
  useNavigate,
  useRouter,
  useSearch,
} from '@tanstack/react-router';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { type ComponentType, useCallback, useRef } from 'react';

declare module '@tanstack/react-router' {
  interface HistoryState {
    listed?: boolean;
    opened?: number;
  }
}

const panels: Record<SettingsSection, ComponentType> = {
  appearance: Appearance,
  computer: Computer,
  connectors: Connectors,
  labs: Labs,
  memory: Memory,
  notifications: Notifications,
  profile: Profile,
  providers: Providers,
  shortcuts: Shortcuts,
  skills: Skills,
  trash: Trash,
  usage: UsagePanel,
  workspace: Workspace,
};

function SettingsNav({
  current,
  groups,
}: {
  current: SettingsSection;
  groups: SettingsSection[][];
}) {
  return (
    <nav
      aria-label='Settings'
      className='sticky top-0 hidden w-48 shrink-0 flex-col gap-4 self-start py-8 pl-4 @2xl:flex'
    >
      {groups.map((group) => (
        <div key={group[0]} className='flex flex-col gap-0.5'>
          {group.map((id) => {
            const Icon = settingsIcons[id];

            return (
              <Link
                key={id}
                aria-current={current === id ? 'page' : undefined}
                className={cn(
                  'flex items-center gap-2 rounded-menu px-3 py-2 text-sm text-muted-foreground transition-colors hover:bg-muted hover:text-foreground',
                  current === id && 'bg-muted font-medium text-foreground'
                )}
                replace
                search={{ section: id }}
                state
                to='/settings'
              >
                <Icon aria-hidden='true' className='size-4' />
                {settingsLabels[id]}
              </Link>
            );
          })}
        </div>
      ))}
    </nav>
  );
}

function SettingsList({ groups }: { groups: SettingsSection[][] }) {
  return (
    <Page className='@2xl:hidden'>
      <PageHeader title='Settings' />
      <nav aria-label='Settings' className='flex flex-col gap-4'>
        {groups.map((group) => (
          <ul key={group[0]} className='flex flex-col gap-0.5'>
            {group.map((id) => {
              const Icon = settingsIcons[id];

              return (
                <ListRow key={id} asChild>
                  <Link
                    search={{ section: id }}
                    state={{ listed: true }}
                    to='/settings'
                  >
                    <Icon
                      aria-hidden='true'
                      className='size-4 shrink-0 text-muted-foreground'
                    />
                    <span className='flex-1 truncate'>
                      {settingsLabels[id]}
                    </span>
                    <ChevronRight
                      aria-hidden='true'
                      className='size-4 shrink-0 text-muted-foreground'
                    />
                  </Link>
                </ListRow>
              );
            })}
          </ul>
        ))}
      </nav>
    </Page>
  );
}

function useSwipedBack({
  connecting,
  section,
}: {
  connecting: boolean;
  section: SettingsSection | undefined;
}) {
  const navigate = useNavigate();
  const router = useRouter();

  const listed = useLocation({ select: ({ state }) => state.listed });

  const wide = useMediaQuery('(min-width: 42rem)');

  const toConnectors = useBackToConnectors();

  const toSettings = () =>
    listed
      ? router.history.back()
      : void navigate({ replace: true, to: '/settings' });

  if (!section || wide || !inHomeScreenApp()) {
    return undefined;
  }

  return () => {
    skipTransition(router);

    if (connecting) {
      toConnectors();
    } else {
      toSettings();
    }
  };
}

function BackToSettings() {
  const router = useRouter();
  const listed = useLocation({ select: ({ state }) => state.listed });

  return (
    <Button asChild className='@2xl:hidden' size='sm' variant='quiet'>
      <Link
        onClick={(event) => {
          if (listed) {
            event.preventDefault();
            router.history.back();
          }
        }}
        replace
        to='/settings'
      >
        <ChevronLeft aria-hidden='true' />
        Settings
      </Link>
    </Button>
  );
}

function BackToChat({ className }: { className?: string }) {
  const router = useRouter();

  const {
    __TSR_index: index,
    listed,
    opened = 0,
  } = useLocation({
    select: ({ state }) => state,
  });

  const steps = (listed ? 2 : 1) + opened;

  return (
    <Button asChild className={className} size='sm' variant='quiet'>
      <Link
        onClick={(event) => {
          if (index >= steps) {
            event.preventDefault();
            router.history.go(-steps);
          }
        }}
        to='/'
      >
        <ChevronLeft aria-hidden='true' />
        Back to chat
      </Link>
    </Button>
  );
}

export function Settings() {
  useDocumentTitle('Settings');

  const { connector, section: requested } = settingsSearchSchema.parse(
    useSearch({ strict: false })
  );

  const groups = useSettingsGroups();

  const section =
    requested && groups.flat().includes(requested) ? requested : undefined;

  const connecting = section === 'connectors' && connector !== undefined;

  const current = section ?? openingSection;

  const Panel = panels[current];

  const onBack = useSwipedBack({ connecting, section });

  const place = `${section}:${connector}`;

  const scroller = useRef<HTMLDivElement>(null);

  const openAtTop = useCallback((opened: HTMLDivElement | null) => {
    if (opened) {
      scroller.current?.scrollTo(0, 0);
    }
  }, []);

  return (
    <div className='@container fill-visible flex view-screen flex-col bg-background pt-safe px-safe'>
      <header className='view-header flex shrink-0 items-center bg-background px-2 py-2'>
        {section && !connecting && <BackToSettings />}
        {connecting && <BackToConnectors className='@2xl:hidden' />}
        <BackToChat className={cn(section && 'hidden @2xl:inline-flex')} />
      </header>
      <SwipeBack
        behind={
          connecting ? (
            <Page>
              <Connectors />
            </Page>
          ) : (
            <SettingsList groups={groups} />
          )
        }
        className='min-h-0 flex-1 overflow-y-auto'
        onBack={onBack}
        place={place}
        ref={scroller}
      >
        <div className='mx-auto flex min-h-full w-full max-w-5xl'>
          <SettingsNav current={current} groups={groups} />
          <div
            key={place}
            className='min-w-0 flex-1 view-page bg-background'
            ref={openAtTop}
          >
            {!section && <SettingsList groups={groups} />}
            <Page className={cn(!section && 'hidden @2xl:flex')}>
              {connecting ? <ConnectorPage id={connector} /> : <Panel />}
            </Page>
          </div>
        </div>
      </SwipeBack>
    </div>
  );
}
