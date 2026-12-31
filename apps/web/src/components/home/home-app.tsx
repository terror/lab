import type { Grab } from '@/components/artifacts/frame-port';
import { SandboxFrame } from '@/components/artifacts/sandbox-frame';
import { LoadError } from '@/components/shared/load-error';
import { Sigil } from '@/components/ui/sigil';
import { useAppFrame } from '@/lib/data/app-frame';
import { appSeed } from '@/lib/data/artifact-ids';
import { useArtifact } from '@/lib/data/artifacts';
import { appendDraft } from '@/lib/data/drafts';
import { useNavigate } from '@tanstack/react-router';
import { type RefObject, memo, useCallback } from 'react';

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

  const frame = useAppFrame({
    artifactId,
    chatless: !chat,
    conversationId,
    html: app?.content ?? '',
    reader: !owned,
  });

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

  const ready = app && frame;

  return (
    <div className='flex min-h-0 flex-1 items-center justify-center text-foreground/80'>
      {ready && (
        <div className='size-full animate-in duration-slow fade-in'>
          <SandboxFrame
            fill
            html={frame.html}
            kit={app.kit}
            on={{
              ...frame.on,
              grab: onGrab,
              height: onFit,
              send: owned && chat ? onSend : undefined,
            }}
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
