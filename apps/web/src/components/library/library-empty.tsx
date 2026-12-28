import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { emptyCopy } from '@/lib/feel/voice';
import { Link } from '@tanstack/react-router';

export function LibraryEmpty({
  filtered,
  onClear,
}: {
  filtered: boolean;
  onClear: () => void;
}) {
  const emptyState = emptyCopy(filtered ? 'matches' : 'library');

  if (filtered) {
    return (
      <EmptyState
        action={
          <Button onClick={onClear} size='sm' variant='outline'>
            Show everything
          </Button>
        }
        {...emptyState}
      />
    );
  }

  return (
    <EmptyState
      action={
        <Button asChild size='sm' variant='outline'>
          <Link to='/'>Start a chat</Link>
        </Button>
      }
      {...emptyState}
    />
  );
}
