import { Button } from '@/components/ui/button';
import { ListRow, ListRowButton } from '@/components/ui/list-row';
import { SectionHeading } from '@/components/ui/section-heading';
import {
  type MemoryState,
  type SavedMemory,
  changedAt,
  editMemory,
  keepMerges,
  newestFirst,
  undoMerges,
  useForgetMemory,
  useMemoryUpdate,
} from '@/lib/data/memory';
import { shortDate } from '@/lib/format';
import { cn } from '@/lib/utils';
import { ChevronDown } from 'lucide-react';

import { type EditMemory, MemoryRow, rowAfter } from './memory-list';

export function TidiedLine({
  merges,
  onToggle,
  open,
  stale,
}: {
  merges: MemoryState['merges'];
  onToggle: () => void;
  open: boolean;
  stale: number;
}) {
  const originals = merges.reduce((sum, { from }) => sum + from.length, 0);

  return (
    <ul>
      <ListRow asChild className='text-muted-foreground'>
        <ListRowButton aria-expanded={open} onClick={onToggle}>
          <span className='flex min-w-0 flex-1 flex-col sm:flex-row sm:gap-1.5'>
            {merges.length > 0 && (
              <span>
                Lab merged {originals} memories into {merges.length}
              </span>
            )}
            {merges.length > 0 && stale > 0 && (
              <span aria-hidden='true' className='max-sm:hidden'>
                ·
              </span>
            )}
            {stale > 0 && <span>{stale} may be out of date</span>}
          </span>
          <ChevronDown
            aria-hidden='true'
            className={cn(
              'mr-1.5 size-4 shrink-0 transition-transform',
              open && 'rotate-180'
            )}
          />
        </ListRowButton>
      </ListRow>
    </ul>
  );
}

function StaleRow({
  memory,
  onEdit,
}: {
  memory: SavedMemory;
  onEdit: EditMemory;
}) {
  const { details = '', id, project, text } = memory;

  const forget = useForgetMemory();
  const keep = useMemoryUpdate(editMemory);

  const pending = forget.isPending || keep.isPending;

  const date = shortDate(changedAt(memory));

  return (
    <ListRow>
      <span className='flex min-w-0 flex-1 flex-col sm:flex-row sm:items-center sm:gap-3'>
        <span className='flex min-w-0 flex-1 flex-col'>
          <span className='wrap-anywhere'>{text}</span>
          <span className='text-muted-foreground'>
            {project ? `Only in ${project.name} · ${date}` : date}
          </span>
        </span>
        <span className='flex shrink-0 max-sm:-ml-2.5 sm:-mr-1 pointer-coarse:gap-4'>
          <Button
            aria-label={`Keep ${text}`}
            disabled={pending}
            onClick={({ currentTarget }) => {
              rowAfter(currentTarget)?.focus();
              keep.mutate({ details, id, text });
            }}
            size='sm'
            variant='quiet'
          >
            Keep
          </Button>
          <Button
            aria-label={`Edit ${text}`}
            onClick={({ currentTarget }) =>
              onEdit({ kind: 'edit', memory, next: rowAfter(currentTarget) })
            }
            size='sm'
            variant='quiet'
          >
            Edit
          </Button>
          <Button
            aria-label={`Forget ${text}`}
            disabled={pending}
            onClick={({ currentTarget }) => {
              rowAfter(currentTarget)?.focus();
              forget.mutate(memory);
            }}
            size='sm'
            variant='quiet'
          >
            Forget
          </Button>
        </span>
      </span>
    </ListRow>
  );
}

export function TidiedMemories({
  memories,
  merges,
  onEdit,
  stale,
}: {
  memories: readonly SavedMemory[];
  merges: MemoryState['merges'];
  onEdit: EditMemory;
  stale: readonly SavedMemory[];
}) {
  const keep = useMemoryUpdate(keepMerges);
  const undo = useMemoryUpdate(undoMerges);

  const pending = keep.isPending || undo.isPending;

  const originals = new Map(merges.map(({ from, id }) => [id, from]));

  const merged = newestFirst(memories.filter(({ id }) => originals.has(id)));

  return (
    <>
      {merges.length > 0 && (
        <section className='flex flex-col gap-2'>
          <SectionHeading
            actions={
              <div className='-mr-2.5 flex pointer-coarse:gap-4'>
                <Button
                  aria-label='Undo all merges'
                  disabled={pending}
                  onClick={() => undo.mutate(undefined)}
                  size='sm'
                  variant='quiet'
                >
                  Undo
                </Button>
                <Button
                  aria-label='Keep all merges'
                  disabled={pending}
                  onClick={() => keep.mutate(undefined)}
                  size='sm'
                  variant='quiet'
                >
                  Keep
                </Button>
              </div>
            }
          >
            Merged by Lab
          </SectionHeading>
          <ul className='flex flex-col gap-0.5'>
            {merged.map((memory) => (
              <MemoryRow
                key={memory.id}
                memory={memory}
                notes={originals.get(memory.id)?.map((fact) => `“${fact}”`)}
                onEdit={onEdit}
              />
            ))}
          </ul>
        </section>
      )}
      {stale.length > 0 && (
        <section className='flex flex-col gap-2'>
          <SectionHeading>May be out of date</SectionHeading>
          <ul className='flex flex-col gap-0.5'>
            {stale.map((memory) => (
              <StaleRow key={memory.id} memory={memory} onEdit={onEdit} />
            ))}
          </ul>
        </section>
      )}
    </>
  );
}
