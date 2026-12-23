import { SettingRow } from '@/components/settings/setting-row';
import { Keys } from '@/components/ui/kbd';
import { PageHeader } from '@/components/ui/page';
import { SectionHeading } from '@/components/ui/section-heading';
import { inDesktopApp } from '@/lib/native';
import { newChatKeys, searchKeys, settingsKeys } from '@/lib/shortcuts';

type Shortcut = { keys: string[]; label: string };

function sections(): { label: string; shortcuts: Shortcut[] }[] {
  const windowShortcuts = [
    { keys: ['⌘', '['], label: 'Back' },
    { keys: ['⌘', ']'], label: 'Forward' },
    { keys: ['⌘', 'R'], label: 'Reload' },
  ];

  return [
    {
      label: 'Anywhere',
      shortcuts: [
        { keys: newChatKeys(), label: 'New chat' },
        { keys: searchKeys, label: 'Search' },
        { keys: settingsKeys, label: 'Settings' },
        ...(inDesktopApp() ? windowShortcuts : []),
      ],
    },
    {
      label: 'Writing',
      shortcuts: [
        { keys: ['↵'], label: 'Send' },
        { keys: ['⇧', '↵'], label: 'New line' },
        { keys: ['/'], label: 'Commands' },
        { keys: ['⌥', '↵'], label: 'Start in background' },
        { keys: ['⌘', '↵'], label: 'Steer the current answer' },
      ],
    },
    {
      label: 'Search',
      shortcuts: [
        { keys: ['⌘', '↵'], label: 'Ask Lab' },
        { keys: ['⇥'], label: 'Filter results' },
      ],
    },
  ];
}

export function Shortcuts() {
  return (
    <>
      <PageHeader
        description='Get around Lab from the keyboard.'
        title='Shortcuts'
      />
      {sections().map(({ label, shortcuts }) => (
        <section key={label} className='flex flex-col gap-1'>
          <SectionHeading>{label}</SectionHeading>
          <ul className='flex flex-col gap-0.5'>
            {shortcuts.map((shortcut) => (
              <SettingRow
                key={shortcut.label}
                control={<Keys keys={shortcut.keys} />}
                label={shortcut.label}
              />
            ))}
          </ul>
        </section>
      ))}
    </>
  );
}
