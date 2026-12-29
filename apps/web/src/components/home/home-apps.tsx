import { Button } from '@/components/ui/button';
import { Sigil } from '@/components/ui/sigil';
import { appSeed } from '@/lib/data/artifact-ids';
import type { HomeApp } from '@/lib/data/home-apps';
import { cn } from '@/lib/utils';
import { Link } from '@tanstack/react-router';

export function HomeApps({
  apps,
  leaving,
}: {
  apps: HomeApp[];
  leaving: boolean;
}) {
  return (
    <ul
      aria-label='Apps'
      className={cn(
        'flex animate-in flex-wrap justify-center gap-2 transition-opacity duration-base fade-in',
        leaving && 'opacity-0'
      )}
      inert={leaving}
    >
      {apps.map(({ artifactId, conversationId, title }) => (
        <li key={`${conversationId}/${artifactId}`} className='flex min-w-0'>
          <Button asChild className='max-w-60' variant='outline'>
            <Link
              params={{ artifactId, conversationId }}
              to='/apps/$conversationId/$artifactId'
            >
              <Sigil kind='app' seed={appSeed(conversationId, artifactId)} />
              <span className='truncate'>{title}</span>
            </Link>
          </Button>
        </li>
      ))}
    </ul>
  );
}
