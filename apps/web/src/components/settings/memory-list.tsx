import { IconButton } from '@/components/ui/icon-button';
import { ListRow, ListRowButton } from '@/components/ui/list-row';
import {
  type SavedMemory,
  changedAt,
  useForgetMemory,
} from '@/lib/data/memory';
import { shortDate } from '@/lib/format';
import { Trash2 } from 'lucide-react';

import type { Editing } from './memory-dialog';

export type EditMemory = (editing: Editing) => void;

export function rowAfter(element: HTMLElement) {
  const row = element.closest('li');

  return (
    row?.nextElementSibling ?? row?.previousElementSibling
  )?.querySelector('button');
}

export function MemoryRow({
  memory,
  notes,
  onEdit,
}: {
  memory: SavedMemory;
  notes?: readonly string[];
  onEdit: EditMemory;
}) {
  const { stale, text } = memory;

  const forget = useForgetMemory();

  return (
    <ListRow
      asChild
      actions={
        <IconButton
          className='absolute -top-3.5 right-0 pointer-coarse:hidden'
          disabled={forget.isPending}
          label={`Forget ${text}`}
          onClick={({ currentTarget }) => {
            rowAfter(currentTarget)?.focus();
            forget.mutate(memory);
          }}
          size='icon-sm'
          tip='Forget'
        >
          <Trash2 aria-hidden='true' />
        </IconButton>
      }
    >
      <ListRowButton
        aria-haspopup='dialog'
        onClick={({ currentTarget }) =>
          onEdit({ kind: 'edit', memory, next: rowAfter(currentTarget) })
        }
      >
        <span className='flex min-w-0 flex-1 items-start gap-3'>
          <span className='flex min-w-0 flex-1 flex-col'>
            <span className='line-clamp-2 wrap-anywhere'>{text}</span>
            {[...(stale ? ['May be out of date'] : []), ...(notes ?? [])].map(
              (note) => (
                <span
                  key={note}
                  className='line-clamp-2 wrap-anywhere text-muted-foreground'
                >
                  {note}
                </span>
              )
            )}
          </span>
          <span className='shrink-0 text-muted-foreground tabular-nums transition-opacity pointer-fine:group-hover/list-row:opacity-0 pointer-fine:group-has-focus-visible/list-row:opacity-0'>
            {shortDate(changedAt(memory))}
          </span>
        </span>
      </ListRowButton>
    </ListRow>
  );
}

export function MemoryList({
  memories,
  notesOf,
  onEdit,
}: {
  memories: readonly SavedMemory[];
  notesOf?: (memory: SavedMemory) => readonly string[];
  onEdit: EditMemory;
}) {
  return (
    <ul className='flex flex-col gap-0.5'>
      {memories.map((memory) => (
        <MemoryRow
          key={memory.id}
          memory={memory}
          notes={notesOf?.(memory)}
          onEdit={onEdit}
        />
      ))}
    </ul>
  );
}
