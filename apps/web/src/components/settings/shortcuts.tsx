import { SettingRow } from '@/components/settings/setting-row';
import { Button } from '@/components/ui/button';
import { FieldError } from '@/components/ui/field';
import { Keys } from '@/components/ui/kbd';
import { PageHeader } from '@/components/ui/page';
import { SectionHeading } from '@/components/ui/section-heading';
import { usePreference } from '@/lib/data/preferences';
import { useAskShortcut, useShortcutKeys } from '@/lib/data/shortcuts';
import { host } from '@/lib/host';
import {
  changeAskShortcut,
  changeShortcut,
  shortcutKeys,
  shortcutLabels,
} from '@/lib/shortcuts';
import { assertNever } from '@lab/protocol/assert';
import {
  SHORTCUT_COMMANDS,
  type ShortcutCommand,
} from '@lab/protocol/preferences';
import { type KeyboardEvent, type ReactNode, useState } from 'react';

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
  { keys: ['↑'], label: 'Edit your last message' },
];

const searchShortcuts: Shortcut[] = [
  { keys: ['⌘', 'F'], label: 'Find in this chat' },
  { keys: ['⌘', '↵'], label: 'Ask Lab' },
  { keys: ['⇥'], label: 'Filter results' },
];

type Recorded =
  | { error: string; kind: 'refused' }
  | { kind: 'changed' }
  | { kind: 'waiting' };

function RecordRow({
  description,
  hint,
  keys,
  label,
  onRecord,
}: {
  description?: string;
  hint?: string;
  keys: string[];
  label: string;
  onRecord: (event: globalThis.KeyboardEvent) => Recorded;
}) {
  const [recording, setRecording] = useState<{ error?: string }>();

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

    const result = onRecord(event.nativeEvent);

    switch (result.kind) {
      case 'changed':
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
          aria-description={keys.join(' ') || 'Off'}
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
          {recording && 'Press keys…'}
          {!recording && (keys.length > 0 ? <Keys keys={keys} /> : 'Off')}
        </Button>
      }
      description={
        recording?.error ? (
          <FieldError>{recording.error}</FieldError>
        ) : (
          (recording && hint) || description
        )
      }
      label={label}
    />
  );
}

function ShortcutRow({ command }: { command: ShortcutCommand }) {
  const [changed, setChanged] = usePreference('shortcuts');
  const keys = useShortcutKeys()[command];

  return (
    <RecordRow
      keys={keys}
      label={shortcutLabels[command]}
      onRecord={(event) => {
        const result = changeShortcut(command, event, changed);

        if (result.kind === 'changed') {
          setChanged(result.shortcuts);
        }

        return result;
      }}
    />
  );
}

function AskRow() {
  const [shortcut, setShortcut] = useAskShortcut();

  if (shortcut === undefined) {
    return null;
  }

  return (
    <RecordRow
      description='Opens a message box over any app on this Mac.'
      hint='Press ⌫ to turn it off.'
      keys={shortcut === null ? [] : shortcutKeys(shortcut)}
      label='Ask from anywhere'
      onRecord={(event) => {
        const result = changeAskShortcut(event);

        if (result.kind === 'changed') {
          setShortcut(result.shortcut);
        }

        return result;
      }}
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
      <PageHeader
        description='Get around Lab from the keyboard. Click an outlined shortcut to change it.'
        title='Shortcuts'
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
        shortcuts={host.can('shortcuts.set') ? windowShortcuts : []}
      >
        {SHORTCUT_COMMANDS.map((command) => (
          <ShortcutRow key={command} command={command} />
        ))}
        <AskRow />
      </Section>
      <Section label='Writing' shortcuts={writingShortcuts} />
      <Section label='Search' shortcuts={searchShortcuts} />
    </>
  );
}
