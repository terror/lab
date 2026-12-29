import { AppMenu } from '@/components/artifacts/app-menu';
import { SandboxFrame } from '@/components/artifacts/sandbox-frame';
import { Sigil } from '@/components/ui/sigil';
import { artifactCalls, previewCalls } from '@/lib/data/artifact-calls';
import { appSeed } from '@/lib/data/artifact-ids';
import { useArtifact } from '@/lib/data/artifacts';
import { type LibraryApp, useLibraryImages } from '@/lib/data/library';
import { Link } from '@tanstack/react-router';
import { useEffect, useMemo, useState } from 'react';

const COVER_SCALE = 3;

function useReached(element: Element | null) {
  const [reached, setReached] = useState(false);

  useEffect(() => {
    if (!element) {
      return undefined;
    }

    const observer = new IntersectionObserver(([entry]) => {
      if (entry?.isIntersecting) {
        setReached(true);
        observer.disconnect();
      }
    });

    observer.observe(element);

    return () => observer.disconnect();
  }, [element]);

  return reached;
}

function AppCover({
  app: { artifactId, conversationId, guest, title },
}: {
  app: LibraryApp;
}) {
  const artifact = useArtifact(conversationId, artifactId).data;

  const html = useLibraryImages(
    artifact?.content ?? '',
    conversationId,
    guest ? artifactId : undefined
  );

  const onCall = useMemo(
    () => previewCalls(artifactCalls(conversationId, artifactId)),
    [artifactId, conversationId]
  );

  return (
    artifact &&
    html !== undefined && (
      <span
        className='pointer-events-none absolute top-0 left-0 block origin-top-left animate-in bg-background p-4 duration-slow fade-in'
        inert
        style={{
          height: `${COVER_SCALE * 100}%`,
          scale: 1 / COVER_SCALE,
          width: `${COVER_SCALE * 100}%`,
        }}
      >
        <SandboxFrame
          fill
          html={html}
          kit={artifact.kit}
          onCall={onCall}
          title={title}
        />
      </span>
    )
  );
}

export function AppTile({ app }: { app: LibraryApp }) {
  const { artifactId, conversationId, from, guest, title } = app;

  const [tile, setTile] = useState<HTMLElement | null>(null);
  const reached = useReached(tile);

  return (
    <div ref={setTile} className='group relative min-w-0'>
      <Link
        className='flex aspect-square min-w-0 flex-col overflow-hidden rounded-xl border bg-muted focus-ring-inset'
        params={{ artifactId, conversationId }}
        to='/apps/$conversationId/$artifactId'
      >
        <span className='relative flex min-h-0 flex-1 items-center justify-center overflow-hidden text-foreground/80'>
          <Sigil
            kind='app'
            seed={appSeed(conversationId, artifactId)}
            size='lg'
          />
          {reached && <AppCover app={app} />}
        </span>
        <span className='flex h-10 shrink-0 items-center gap-2 pr-10 pl-3 text-sm'>
          <span className='truncate font-medium'>{title}</span>
          {from && (
            <span className='truncate text-muted-foreground'>{from}</span>
          )}
        </span>
      </Link>
      <AppMenu
        app={app}
        className='absolute right-1.5 bottom-1 hover-reveal group-focus-within:opacity-100 group-hover:opacity-100'
        guest={guest}
        owned={!from}
        size='icon-sm'
      />
    </div>
  );
}
