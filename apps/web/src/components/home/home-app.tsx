import { type Grab, SandboxFrame } from '@/components/artifacts/sandbox-frame';
import { LoadError } from '@/components/shared/load-error';
import { Sigil } from '@/components/ui/sigil';
import { artifactCalls, useSaves } from '@/lib/data/artifact-calls';
import { appSeed } from '@/lib/data/artifact-ids';
import { useArtifact } from '@/lib/data/artifacts';
import { appendDraft } from '@/lib/data/drafts';
import { useLibraryImages } from '@/lib/data/library';
import { useNavigate } from '@tanstack/react-router';
import { type RefObject, memo, useCallback, useMemo } from 'react';

export const HomeApp = memo(function HomeApp({
  artifactId,
  conversationId,
  grabber,
  onHeight,
  place,
  reached,
  title,
}: {
  artifactId: string;
  conversationId: number;
  grabber: RefObject<(place: string, grab: Grab) => void>;
  onHeight: (place: string, height: number) => void;
  place: string;
  reached: boolean;
  title: string;
}) {
  const navigate = useNavigate();

  const artifact = useArtifact(
    reached ? conversationId : undefined,
    artifactId
  );

  const app = artifact.data;
  const owned = app?.owned !== false;
  const chat = app?.chat !== false;

  const html = useLibraryImages(
    app?.content ?? '',
    conversationId,
    chat ? undefined : artifactId
  );

  const onCall = useMemo(
    () => artifactCalls(conversationId, artifactId, !owned),
    [artifactId, conversationId, owned]
  );

  const onWatch = useSaves(conversationId, artifactId);

  const onSend = useCallback(
    (text: string) => {
      appendDraft(conversationId, text);

      void navigate({
        params: { artifactId, conversationId },
        to: '/apps/$conversationId/$artifactId',
      });
    },
    [artifactId, conversationId, navigate]
  );

  const onFit = useCallback(
    (height: number) => onHeight(place, height),
    [onHeight, place]
  );

  const onGrab = useCallback(
    (grab: Grab) => grabber.current(place, grab),
    [grabber, place]
  );

  const ready = app && html !== undefined;

  return (
    <div className='flex min-h-0 flex-1 items-center justify-center text-foreground/80'>
      {ready && (
        <div className='size-full animate-in duration-slow fade-in'>
          <SandboxFrame
            fill
            html={html}
            kit={app.kit}
            onCall={onCall}
            onGrab={onGrab}
            onHeight={onFit}
            onSend={owned && chat ? onSend : undefined}
            onWatch={onWatch}
            place={place}
            title={title}
          />
        </div>
      )}
      {!ready && artifact.isLoadingError && (
        <LoadError onRetry={() => artifact.refetch()} subject='this app' />
      )}
      {!ready && !artifact.isLoadingError && (
        <Sigil
          kind='app'
          seed={appSeed(conversationId, artifactId)}
          size='lg'
        />
      )}
    </div>
  );
});
