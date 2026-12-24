import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import {
  type MemoryState,
  keepMerges,
  undoMerges,
  useMemoryUpdate,
} from '@/lib/data/memory';

const list = new Intl.ListFormat('en');

export function MemoryMerges({ merges }: Pick<MemoryState, 'merges'>) {
  const keep = useMemoryUpdate(keepMerges);
  const undo = useMemoryUpdate(undoMerges);

  if (merges.length === 0) {
    return null;
  }

  const pending = keep.isPending || undo.isPending;

  return (
    <Card className='gap-3 text-sm' variant='outline'>
      <p className='font-medium'>Lab merged some memories</p>
      <ul className='flex flex-col gap-2'>
        {merges.map(({ from, id, text }) => (
          <li key={id} className='flex flex-col'>
            <span>{text}</span>
            <span className='text-muted-foreground'>
              From {list.format(from.map((fact) => `“${fact}”`))}
            </span>
          </li>
        ))}
      </ul>
      <div className='flex gap-2'>
        <Button
          disabled={pending}
          onClick={() => undo.mutate(undefined)}
          size='sm'
          variant='outline'
        >
          Undo
        </Button>
        <Button
          disabled={pending}
          onClick={() => keep.mutate(undefined)}
          size='sm'
          variant='ghost'
        >
          Keep
        </Button>
      </div>
    </Card>
  );
}
