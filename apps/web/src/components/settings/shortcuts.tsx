import { SettingRow } from '@/components/settings/setting-row';
import { Button } from '@/components/ui/button';
import { FieldError } from '@/components/ui/field';
import { Keys } from '@/components/ui/kbd';
import { SectionHeading } from '@/components/ui/section-heading';
import { usePreference } from '@/lib/data/preferences';
import { useShortcutKeys } from '@/lib/data/shortcuts';
import { inDesktopApp } from '@/lib/desktop/native';
import { changeShortcut, shortcutLabels } from '@/lib/shortcuts';
import { assertNever } from '@lab/protocol/assert';
import {
  SHORTCUT_COMMANDS,
  type ShortcutCommand,
} from '@lab/protocol/preferences';
import { type KeyboardEvent, type ReactNode, useState } from 'react';

import { SettingsHeader } from './settings-header';

type Shortcut = { keys: string[]; label: string };

const windowShortcuts: Shortcut[] = [
  { keys: ['⌘', '['], label: 'Back' },
  { keys: ['⌘', ']'], label: 'Forward' },
  { keys: ['⌘', 'R'], label: 'Reload' },
];

const writingShortcuts: Shortcut[] = [
  { keys: ['↵'], label: 'Send' },
  { keys: ['⇧', '↵'], label: 'New line' },
  { keys: ['/'], label: 'Skills and actions' },
  { keys: ['@'], label: 'Files, chats, apps and people' },
  { keys: ['⌥', '↵'], label: 'Start in background' },
];

const searchShortcuts: Shortcut[] = [
  { keys: ['⌘', 'F'], label: 'Find in this chat' },
  { keys: ['⌘', '↵'], label: 'Ask Lab' },
  { keys: ['⇥'], label: 'Filter results' },
];

function ShortcutRow({ command }: { command: ShortcutCommand }) {
  const [changed, setChanged] = usePreference('shortcuts');
  const [recording, setRecording] = useState<{ error?: string }>();
  const keys = useShortcutKeys()[command];

  const label = shortcutLabels[command];

  const stop = () => setRecording(undefined);

  const record = (event: KeyboardEvent) => {
    if (!recording || event.key === 'Tab') {
      return;
    }

    event.preventDefault();
    event.stopPropagation();

    if (event.key === 'Escape') {
      stop();

      return;
    }

    const result = changeShortcut(command, event.nativeEvent, changed);

    switch (result.kind) {
      case 'changed':
        setChanged(result.shortcuts);
        stop();
        break;
      case 'refused':
        setRecording({ error: result.error });
        break;
      case 'waiting':
        setRecording({});
        break;
      default:
        assertNever(result);
    }
  };

  return (
    <SettingRow
      control={
        <Button
          aria-description={keys.join(' ')}
          aria-label={
            recording ? `Press keys for ${label}` : `Change ${label} shortcut`
          }
          onBlur={stop}
          onClick={(event) => {
            event.currentTarget.focus();
            setRecording((current) => current ?? {});
          }}
          onKeyDown={record}
          size='sm'
          variant='outline'
        >
          {recording ? 'Press keys…' : <Keys keys={keys} />}
        </Button>
      }
      description={
        recording?.error && <FieldError>{recording.error}</FieldError>
      }
      label={label}
    />
  );
}

function Section({
  actions,
  children,
  label,
  shortcuts,
}: {
  actions?: ReactNode;
  children?: ReactNode;
  label: string;
  shortcuts: Shortcut[];
}) {
  return (
    <section className='flex flex-col gap-1'>
      <SectionHeading actions={actions}>{label}</SectionHeading>
      <ul className='flex flex-col gap-0.5'>
        {children}
        {shortcuts.map((shortcut) => (
          <SettingRow
            key={shortcut.label}
            control={<Keys keys={shortcut.keys} />}
            label={shortcut.label}
          />
        ))}
      </ul>
    </section>
  );
}

export function Shortcuts() {
  const [changed, setChanged] = usePreference('shortcuts');

  return (
    <>
      <SettingsHeader
        description='Get around Lab from the keyboard. Click an outlined shortcut to change it.'
        section='shortcuts'
      />
      <Section
        actions={
          Object.keys(changed).length > 0 && (
            <Button onClick={() => setChanged({})} size='sm' variant='quiet'>
              Reset
            </Button>
          )
        }
        label='Anywhere'
        shortcuts={inDesktopApp() ? windowShortcuts : []}
      >
        {SHORTCUT_COMMANDS.map((command) => (
          <ShortcutRow key={command} command={command} />
        ))}
      </Section>
      <Section label='Writing' shortcuts={writingShortcuts} />
      <Section label='Search' shortcuts={searchShortcuts} />
    </>
  );
}
