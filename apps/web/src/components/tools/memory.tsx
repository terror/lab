import { Card } from '@/components/ui/card';
import { Chip } from '@/components/ui/chip';
import { useMoment } from '@/lib/feel/moment';
import { cn } from '@/lib/utils';
import { readDetails } from '@lab/server/schemas';
import { Bookmark, BookmarkCheck, BookmarkX } from 'lucide-react';

import { declined, text } from './format';
import { PreviewPassage, SettingsLink } from './previews';
import type { ToolRenderers, TypedView } from './types';

function MemoryNote({
  forgotten = false,
  text: note,
}: {
  forgotten?: boolean;
  text: string;
}) {
  return (
    <Card variant='inset'>
      <p
        className={cn(
          'text-sm/relaxed text-foreground',
          forgotten && 'text-muted-foreground line-through'
        )}
      >
        {note}
      </p>
    </Card>
  );
}

const chips = {
  forgotten: { icon: BookmarkX, label: 'Forgot' },
  saved: { icon: Bookmark, label: 'Remembered' },
  updated: { icon: BookmarkCheck, label: 'Updated' },
};

function MemoryChip({
  kind,
  text: note,
}: {
  kind: keyof typeof chips;
  text: string;
}) {
  const saved = useMoment('memory.saved').on;

  const forgotten = kind === 'forgotten';

  const flourish = !forgotten && saved;

  const { icon: Icon, label } = chips[kind];

  return (
    <div className='flex min-w-0 animate-in items-center gap-2 text-sm duration-base fade-in'>
      <Chip tone={forgotten ? 'neutral' : 'done'}>
        <Icon aria-hidden='true' data-ribbon={flourish || undefined} />
        {label}
      </Chip>
      <span
        className={cn(
          'min-w-0 truncate text-muted-foreground',
          forgotten && 'line-through'
        )}
        data-highlight={flourish || undefined}
      >
        {note}
      </span>
      <SettingsLink section='memory'>Manage</SettingsLink>
    </div>
  );
}

const manageMemories = (
  <SettingsLink section='memory'>Manage memories</SettingsLink>
);

function forgottenText({ args, details, history }: TypedView<'forget'>) {
  const saved = text(details?.text);

  if (saved) {
    return saved;
  }

  const id = text(args.id);

  for (const record of history) {
    const remembered =
      record.name === 'remember'
        ? readDetails('remember', record.details)
        : undefined;

    if (remembered && text(remembered.id) === id) {
      return text(remembered.text) ?? text(record.args.text);
    }
  }

  return undefined;
}

function savedText({ args, details }: TypedView<'memory_update' | 'remember'>) {
  return details?.id ? (text(details.text) ?? text(args.text)) : undefined;
}

function savedPreview(view: TypedView<'memory_update' | 'remember'>) {
  const note = savedText(view);

  return note ? <MemoryNote text={note} /> : undefined;
}

export const memoryRenderers = {
  forget: {
    actions: manageMemories,
    icon: BookmarkX,
    inline: (view) => {
      const note = forgottenText(view);

      return !view.active && view.details && note ? (
        <MemoryChip kind='forgotten' text={note} />
      ) : undefined;
    },
    preview: (view) => {
      const note = forgottenText(view);

      if (!note) {
        return (
          <p className='text-sm text-muted-foreground'>
            The forgotten memory's text isn't available.
          </p>
        );
      }

      return <MemoryNote forgotten text={note} />;
    },
    title: ({ active }) => (active ? 'Forgetting a memory' : 'Forgot a memory'),
  },
  memory_read: {
    actions: manageMemories,
    icon: Bookmark,
    preview: ({ details }) => {
      const passage = text(details?.details) ?? text(details?.text);

      return passage ? <PreviewPassage>{passage}</PreviewPassage> : undefined;
    },
    title: ({ active }) => (active ? 'Reading a memory' : 'Read a memory'),
  },
  memory_update: {
    actions: manageMemories,
    icon: BookmarkCheck,
    inline: (view) => {
      const note = savedText(view);

      return !view.active && note ? (
        <MemoryChip kind='updated' text={note} />
      ) : undefined;
    },
    preview: savedPreview,
    title: declined(
      ({ active }) => (active ? 'Updating a memory' : 'Updated a memory'),
      'Didn’t change a memory'
    ),
  },
  remember: {
    actions: manageMemories,
    icon: Bookmark,
    inline: (view) => {
      const note = savedText(view);

      return !view.active && note ? (
        <MemoryChip kind='saved' text={note} />
      ) : undefined;
    },
    preview: savedPreview,
    title: declined(
      ({ active }) => (active ? 'Saving a memory' : 'Saved a memory'),
      'Didn’t save a memory'
    ),
  },
} satisfies Partial<ToolRenderers>;
