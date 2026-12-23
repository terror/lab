import { Computer } from '@/components/settings/computer';
import { Connectors } from '@/components/settings/connectors';
import { Memory } from '@/components/settings/memory';
import { Notifications } from '@/components/settings/notifications';
import { Profile } from '@/components/settings/profile';
import { Providers } from '@/components/settings/providers';
import { SettingRow } from '@/components/settings/setting-row';
import { Shortcuts } from '@/components/settings/shortcuts';
import { Skills } from '@/components/settings/skills';
import { Trash } from '@/components/settings/trash';
import { UsagePanel } from '@/components/settings/usage';
import { Workspace } from '@/components/settings/workspace';
import { Button } from '@/components/ui/button';
import { ListRow } from '@/components/ui/list-row';
import { Page, PageHeader } from '@/components/ui/page';
import { Pills } from '@/components/ui/pills';
import { Switch } from '@/components/ui/switch';
import { usePreference } from '@/lib/data/preferences';
import {
  settingsIcons,
  settingsSearchSchema,
  useSettingsSections,
} from '@/lib/data/settings';
import { type Theme, useTheme } from '@/lib/feel/theme';
import { useDocumentTitle } from '@/lib/feel/title';
import { inPhoneApp, usePhoneTitle } from '@/lib/native';
import { cn } from '@/lib/utils';
import { type SettingsSection, settingsLabels } from '@lab/client/settings';
import {
  Link,
  useCanGoBack,
  useRouter,
  useSearch,
} from '@tanstack/react-router';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import type { ComponentType } from 'react';

const themes: { label: string; value: Theme }[] = [
  { label: 'Light', value: 'light' },
  { label: 'Dark', value: 'dark' },
  { label: 'System', value: 'system' },
];

function Appearance() {
  const [theme, setTheme] = useTheme();
  const [lineNumbers, setLineNumbers] = usePreference('lineNumbers');

  return (
    <>
      <PageHeader description='Theme and code blocks.' title='Appearance' />
      <ul className='flex flex-col gap-0.5'>
        <SettingRow
          control={
            <Pills
              label='Theme'
              onValueChange={setTheme}
              options={themes}
              value={theme}
            />
          }
          label='Theme'
        />
        <SettingRow
          control={
            <Switch
              checked={lineNumbers}
              id='line-numbers'
              onCheckedChange={setLineNumbers}
            />
          }
          htmlFor='line-numbers'
          label='Line numbers in code blocks'
        />
      </ul>
    </>
  );
}

const panels: Record<SettingsSection, ComponentType> = {
  appearance: Appearance,
  computer: Computer,
  connectors: Connectors,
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
  sections,
}: {
  current: SettingsSection;
  sections: SettingsSection[];
}) {
  return (
    <nav
      aria-label='Settings'
      className='sticky top-0 hidden w-48 shrink-0 flex-col gap-0.5 self-start py-8 pl-4 @2xl:flex'
    >
      {sections.map((id) => {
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
            to='/settings'
          >
            <Icon aria-hidden='true' className='size-4' />
            {settingsLabels[id]}
          </Link>
        );
      })}
    </nav>
  );
}

function SettingsList({ sections }: { sections: SettingsSection[] }) {
  return (
    <Page className='@2xl:hidden'>
      <PageHeader title='Settings' />
      <nav aria-label='Settings'>
        <ul className='flex flex-col gap-0.5'>
          {sections.map((id) => {
            const Icon = settingsIcons[id];

            return (
              <ListRow key={id} asChild>
                <Link
                  replace={!inPhoneApp()}
                  search={{ section: id }}
                  to='/settings'
                >
                  <Icon
                    aria-hidden='true'
                    className='size-4 shrink-0 text-muted-foreground'
                  />
                  <span className='flex-1 truncate'>{settingsLabels[id]}</span>
                  <ChevronRight
                    aria-hidden='true'
                    className='size-4 shrink-0 text-muted-foreground'
                  />
                </Link>
              </ListRow>
            );
          })}
        </ul>
      </nav>
    </Page>
  );
}

function BackToChat() {
  const router = useRouter();
  const canGoBack = useCanGoBack();

  return (
    <Button asChild size='sm' variant='quiet'>
      <Link
        onClick={(event) => {
          if (canGoBack) {
            event.preventDefault();
            router.history.back();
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

  const requested = settingsSearchSchema.parse(
    useSearch({ strict: false })
  ).section;

  const sections = useSettingsSections();

  const section =
    requested && sections.includes(requested) ? requested : undefined;

  const Panel = panels[section ?? 'appearance'];

  const phone = inPhoneApp();

  usePhoneTitle(section ? settingsLabels[section] : 'Settings');

  return (
    <div className='@container flex h-svh flex-col bg-background'>
      {!phone && (
        <header className='flex shrink-0 items-center px-2 py-2'>
          <BackToChat />
        </header>
      )}
      <div className='min-h-0 flex-1 overflow-y-auto'>
        <div className='mx-auto flex w-full max-w-5xl'>
          <SettingsNav current={section ?? 'appearance'} sections={sections} />
          {!section && <SettingsList sections={sections} />}
          <Page className={cn(!section && 'hidden @2xl:flex')}>
            {!phone && (
              <Button
                asChild
                className='-mb-4 -ml-2 self-start @2xl:hidden'
                size='sm'
                variant='quiet'
              >
                <Link replace to='/settings'>
                  <ChevronLeft aria-hidden='true' />
                  Settings
                </Link>
              </Button>
            )}
            <Panel />
          </Page>
        </div>
      </div>
    </div>
  );
}
