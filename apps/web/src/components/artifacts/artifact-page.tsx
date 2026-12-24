import { AppComposer } from '@/components/artifacts/app-composer';
import { AppErrors, useAppErrors } from '@/components/artifacts/app-errors';
import { AppMenu } from '@/components/artifacts/app-menu';
import { AppTweaks } from '@/components/artifacts/app-tweaks';
import { VersionBar, VersionMenu } from '@/components/artifacts/app-versions';
import {
  AppProjectMenu,
  useAppStatus,
  useSeenVersion,
} from '@/components/artifacts/artifact-apps';
import { useDownloadApp } from '@/components/artifacts/download';
import { SandboxFrame } from '@/components/artifacts/sandbox-frame';
import { LoadError } from '@/components/shared/load-error';
import { Unavailable } from '@/components/shared/unavailable';
import { IconButton } from '@/components/ui/icon-button';
import { Skeleton } from '@/components/ui/skeleton';
import { StatusNote } from '@/components/ui/status-note';
import { refreshAgentWrites } from '@/lib/data/agent-writes';
import {
  artifactCalls,
  previewCalls,
  useArtifact,
  useArtifactVersion,
  useRestoreVersion,
  useSaveTweaks,
} from '@/lib/data/artifacts';
import {
  addToDraft,
  useConversationSummary,
  useDraft,
} from '@/lib/data/conversations';
import { useLibraryImages } from '@/lib/data/library';
import { type TweakValues, readTweaks } from '@lab/server/app-kit';
import { useQueryClient } from '@tanstack/react-query';
import { Link, useParams } from '@tanstack/react-router';
import { MessageSquare, Pencil, SlidersHorizontal } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';

function AppPage({
  artifactId,
  conversationId,
}: {
  artifactId: string;
  conversationId: number;
}) {
  const artifact = useArtifact(conversationId, artifactId);

  const [picked, setPicked] = useState<number>();
  const past = useArtifactVersion(conversationId, artifactId, picked);
  const restore = useRestoreVersion(conversationId, artifactId);

  const shown = (picked === undefined ? undefined : past.data) ?? artifact.data;

  const html = useLibraryImages(shown?.content ?? '', conversationId);

  const [tweaked, setTweaked] = useState<TweakValues>();
  const save = useSaveTweaks(conversationId, artifactId);

  const { status } = useAppStatus(conversationId, artifactId);
  const from = useSeenVersion(conversationId, artifactId);

  const onCall = useMemo(
    () => artifactCalls(conversationId, artifactId),
    [artifactId, conversationId]
  );

  const download = useDownloadApp();

  const onPreview = useMemo(() => previewCalls(onCall), [onCall]);

  const { errors, onError } = useAppErrors(shown?.version);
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

  const { version } = artifact.data;
  const { kit, title, version: showing } = shown ?? artifact.data;
  const old = showing !== version;
  const tweaks = owned && !old ? (readTweaks(artifact.data.content) ?? []) : [];

  return (
    <div className='flex min-h-0 flex-1 flex-col'>
      <header className='flex h-12 shrink-0 items-center gap-2 px-4'>
        <h1 className='truncate text-sm font-medium'>{title}</h1>
        {from !== undefined && (
          <VersionMenu
            artifactId={artifactId}
            conversationId={conversationId}
            from={Math.min(from ?? showing, showing)}
            onSelect={(next) => {
              setPicked(next === version ? undefined : next);
              setTweaked(undefined);
            }}
            shown={showing}
            version={version}
          />
        )}
        <StatusNote>{status}</StatusNote>
        <div className='ml-auto flex items-center gap-1'>
          {tweaks.length > 0 && (
            <IconButton
              aria-pressed={tweaked !== undefined}
              label='Tweak app'
              onClick={() => setTweaked(tweaked ? undefined : {})}
            >
              <SlidersHorizontal aria-hidden='true' />
            </IconButton>
          )}
          {owned && !old && (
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
          <AppMenu
            app={{ artifactId, conversationId, title: artifact.data.title }}
            onDownload={() => download.mutate({ html, kit, title })}
            owned={owned}
          />
        </div>
      </header>
      {tweaked && tweaks.length > 0 && (
        <AppTweaks
          onCancel={() => setTweaked(undefined)}
          onChange={setTweaked}
          onSave={() =>
            save.mutate(tweaked, { onSuccess: () => setTweaked(undefined) })
          }
          saving={save.isPending || running}
          tweaks={tweaks}
          values={tweaked}
        />
      )}
      {old && (
        <VersionBar
          onLatest={() => setPicked(undefined)}
          onRestore={
            owned
              ? () =>
                  restore.mutate(showing, {
                    onSuccess: () => setPicked(undefined),
                  })
              : undefined
          }
          restoring={restore.isPending || running}
          version={showing}
        />
      )}
      <div className='min-h-0 flex-1 px-4 pb-4'>
        <SandboxFrame
          fill
          html={html}
          kit={kit}
          onCall={old ? onPreview : onCall}
          onError={onError}
          onSend={old ? undefined : onSend}
          title={title}
          tweaks={tweaked}
        />
      </div>
      <AppErrors
        errors={errors}
        onFix={old ? undefined : onSend}
        title={title}
      />
      {owned && changing && !old && (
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
