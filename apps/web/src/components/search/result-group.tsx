import { CommandGroup, CommandItem } from '@/components/ui/command';
import { Kbd, Keys } from '@/components/ui/kbd';
import { Sigil } from '@/components/ui/sigil';
import { type Segment } from '@/lib/data/search';
import type { Row } from '@/lib/data/search-results';

function Highlighted({ segments }: { segments: readonly Segment[] }) {
  return segments.map(({ match, text }, index) =>
    match ? (
      <span key={index} className='font-semibold text-foreground'>
        {text}
      </span>
    ) : (
      text
    )
  );
}

function RowIcon({ icon: Icon }: { icon: Row['icon'] }) {
  if (typeof Icon === 'string') {
    return (
      <Sigil className='mt-0.5 text-muted-foreground' kind='app' seed={Icon} />
    );
  }

  return <Icon aria-hidden='true' className='mt-0.5 text-muted-foreground' />;
}

export function ResultRow({ row }: { row: Row }) {
  return (
    <CommandItem
      className='group items-start gap-2.5 rounded-lg px-2.5 py-2'
      onSelect={row.onSelect}
      value={row.key}
    >
      <RowIcon icon={row.icon} />
      <span className='flex min-w-0 flex-1 flex-col gap-0.5'>
        <span className='flex min-w-0 items-center gap-2'>
          <span className='truncate'>{row.title}</span>
          {row.chip && (
            <span className='max-w-2/5 shrink-0 truncate rounded-full border px-2 text-xs text-muted-foreground'>
              {row.chip}
            </span>
          )}
          <span
            className='ml-auto flex shrink-0 items-center gap-1.5 text-xs text-muted-foreground tabular-nums'
            data-slot='command-shortcut'
          >
            <span className='pointer-fine:group-data-selected:hidden'>
              {row.keys ? (
                <span className='pointer-coarse:hidden'>
                  <Keys keys={row.keys} />
                </span>
              ) : (
                row.meta
              )}
            </span>
            <span className='hidden items-center gap-1.5 pointer-fine:group-data-selected:flex'>
              {row.verb ?? 'Open'} <Kbd>↵</Kbd>
            </span>
          </span>
        </span>
        {row.snippet && (
          <span className='truncate text-xs text-muted-foreground'>
            <Highlighted segments={row.snippet} />
          </span>
        )}
      </span>
    </CommandItem>
  );
}

export function Group({
  heading,
  rows,
}: {
  heading: string;
  rows: readonly Row[];
}) {
  if (rows.length === 0) {
    return null;
  }

  return (
    <CommandGroup heading={heading}>
      {rows.map((row) => (
        <ResultRow key={row.key} row={row} />
      ))}
    </CommandGroup>
  );
}
