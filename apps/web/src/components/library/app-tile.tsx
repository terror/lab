import { Sigil } from '@/components/ui/sigil';
import { appSeed } from '@/lib/data/artifacts';
import type { LibraryApp } from '@/lib/data/library';
import { Link } from '@tanstack/react-router';

export function AppTile({
  app: { artifactId, conversationId, title },
}: {
  app: LibraryApp;
}) {
  return (
    <Link
      className='group flex aspect-square min-w-0 flex-col rounded-xl bg-muted p-3 focus-ring-inset'
      params={{ artifactId, conversationId }}
      to='/apps/$conversationId/$artifactId'
    >
      <span className='flex min-h-0 flex-1 items-center justify-center text-foreground/80 transition-transform duration-slow group-hover:scale-105 motion-reduce:transition-none'>
        <Sigil
          kind='app'
          seed={appSeed(conversationId, artifactId)}
          size='lg'
        />
      </span>
      <span className='truncate text-sm font-medium'>{title}</span>
    </Link>
  );
}
