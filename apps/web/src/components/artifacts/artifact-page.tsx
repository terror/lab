import { AppComposer } from '@/components/artifacts/app-composer';
import { AppErrors, useAppErrors } from '@/components/artifacts/app-errors';
import {
  AppProjectMenu,
  useAppStatus,
  useSeenVersion,
} from '@/components/artifacts/artifact-apps';
import { SandboxFrame } from '@/components/artifacts/sandbox-frame';
import { LoadError } from '@/components/shared/load-error';
import { Unavailable } from '@/components/shared/unavailable';
import { IconButton } from '@/components/ui/icon-button';
import { RollingNumber } from '@/components/ui/rolling-number';
import { Skeleton } from '@/components/ui/skeleton';
import { StatusNote } from '@/components/ui/status-note';
import { refreshAgentWrites } from '@/lib/data/agent-writes';
import { artifactCalls, useArtifact } from '@/lib/data/artifacts';
import {
  addToDraft,
  useConversationSummary,
  useDraft,
} from '@/lib/data/conversations';
import { useLibraryImages } from '@/lib/data/library';
import { useQueryClient } from '@tanstack/react-query';
import { Link, useParams } from '@tanstack/react-router';
import { MessageSquare, Pencil } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';

function Version({ from, version }: { from: number; version: number }) {
  const [shown, setShown] = useState(from);

  useEffect(() => {
    const frame = requestAnimationFrame(() => setShown(version));

    return () => cancelAnimationFrame(frame);
  }, [version]);

  if (version < 2) {
    return undefined;
  }

  return (
    <span className='text-xs text-muted-foreground'>
      v<RollingNumber value={shown} />
    </span>
  );
}

function AppPage({
  artifactId,
  conversationId,
}: {
  artifactId: string;
  conversationId: number;
}) {
  const artifact = useArtifact(conversationId, artifactId);

  const html = useLibraryImages(artifact.data?.content ?? '', conversationId);

  const { status } = useAppStatus(conversationId, artifactId);
  const from = useSeenVersion(conversationId, artifactId);

  const onCall = useMemo(
    () => artifactCalls(conversationId, artifactId),
    [artifactId, conversationId]
  );

  const { errors, onError } = useAppErrors(artifact.data?.version);
  const [draft, setDraft] = useDraft(conversationId);
  const [changing, setChanging] = useState(draft !== '');
  const queryClient = useQueryClient();
  const chat = useConversationSummary(conversationId).data;
  const owned = chat?.owned !== false;
  const running = chat?.running === true;

  useEffect(
    () =>
      running
        ? () => {
            void refreshAgentWrites(queryClient);
          }
        : undefined,
    [queryClient, running]
  );

  const onSend = owned
    ? (message: string) => {
        setDraft(addToDraft(draft, message));
        setChanging(true);
      }
    : undefined;

  if (artifact.isLoadingError) {
    return (
      <div className='flex flex-1 items-center justify-center px-6'>
        <LoadError onRetry={() => artifact.refetch()} subject='this app' />
      </div>
    );
  }

  if (artifact.data === null) {
    return <Unavailable subject='app' />;
  }

  if (!artifact.data || html === undefined) {
    return (
      <div aria-busy='true' className='flex min-h-0 flex-1 flex-col'>
        <div className='flex h-12 items-center px-4'>
          <Skeleton className='w-40' />
        </div>
        <div className='flex-1 p-4'>
          <Skeleton className='size-full rounded-card' />
        </div>
      </div>
    );
  }

  const { kit, title, version } = artifact.data;

  return (
    <div className='flex min-h-0 flex-1 flex-col'>
      <header className='flex h-12 shrink-0 items-center gap-2 px-4'>
        <h1 className='truncate text-sm font-medium'>{title}</h1>
        {from !== undefined && (
          <Version
            from={Math.min(from ?? version, version)}
            version={version}
          />
        )}
        <StatusNote>{status}</StatusNote>
        <div className='ml-auto flex items-center gap-1'>
          {owned && (
            <IconButton
              aria-pressed={changing}
              label='Change app'
              onClick={() => setChanging(!changing)}
            >
              <Pencil aria-hidden='true' />
            </IconButton>
          )}
          <IconButton asChild label='Open chat'>
            <Link params={{ id: conversationId }} to='/c/$id'>
              <MessageSquare aria-hidden='true' />
            </Link>
          </IconButton>
          <AppProjectMenu
            artifactId={artifactId}
            conversationId={conversationId}
          />
        </div>
      </header>
      <div className='min-h-0 flex-1 px-4 pb-4'>
        <SandboxFrame
          fill
          html={html}
          kit={kit}
          onCall={onCall}
          onError={onError}
          onSend={onSend}
          title={title}
        />
      </div>
      <AppErrors errors={errors} onFix={onSend} title={title} />
      {owned && changing && (
        <AppComposer
          conversationId={conversationId}
          running={running}
          title={title}
        />
      )}
    </div>
  );
}

export function ArtifactPage() {
  const { artifactId, conversationId } = useParams({
    from: '/chat/apps/$conversationId/$artifactId',
  });

  return (
    <AppPage
      key={`${conversationId}:${artifactId}`}
      artifactId={artifactId}
      conversationId={conversationId}
    />
  );
}
