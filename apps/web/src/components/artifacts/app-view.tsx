import { AppComposer } from '@/components/artifacts/app-composer';
import {
  AppErrors,
  useAppErrors,
  useAppTrial,
} from '@/components/artifacts/app-errors';
import { AppMenu } from '@/components/artifacts/app-menu';
import { AppTweaks } from '@/components/artifacts/app-tweaks';
import { VersionBar, VersionMenu } from '@/components/artifacts/app-versions';
import {
  AppProjectMenu,
  useAppStatus,
  useSeenVersion,
} from '@/components/artifacts/artifact-apps';
import { useDownloadApp } from '@/components/artifacts/download';
import {
  type AppPart,
  SandboxFrame,
} from '@/components/artifacts/sandbox-frame';
import { LoadError } from '@/components/shared/load-error';
import { Unavailable } from '@/components/shared/unavailable';
import { IconButton } from '@/components/ui/icon-button';
import { Skeleton } from '@/components/ui/skeleton';
import { StatusNote } from '@/components/ui/status-note';
import { useQuotes } from '@/lib/chat/chat-composer';
import { partQuote } from '@/lib/chat/quotes';
import { refreshAgentWrites } from '@/lib/data/agent-writes';
import {
  artifactCalls,
  previewCalls,
  useSaves,
} from '@/lib/data/artifact-calls';
import {
  useArtifact,
  useArtifactVersion,
  useRestoreVersion,
  useSaveTweaks,
} from '@/lib/data/artifacts';
import { useConversationSummary } from '@/lib/data/conversations';
import { addToDraft, useDraft } from '@/lib/data/drafts';
import { useLibraryImages } from '@/lib/data/library';
import { cn } from '@/lib/utils';
import { type TweakValues, readTweaks } from '@lab/app-kit/tweaks';
import { useQueryClient } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import {
  AppWindow,
  MessageSquare,
  Pencil,
  SlidersHorizontal,
  SquareMousePointer,
  X,
} from 'lucide-react';
import { type ReactNode, useEffect, useMemo, useState } from 'react';

export type Shown = {
  html: string;
  id: string;
  kit?: number;
  title: string;
  version: number;
};

type View =
  | { changing: boolean; kind: 'latest' }
  | { changing: boolean; kind: 'tweaking'; values: TweakValues }
  | { kind: 'past'; version: number };

type Beside = {
  focusComposer: () => void;
  made?: Shown;
  onClose: () => void;
  updating: boolean;
};

function Placeholder({
  beside,
  busy,
  children,
}: {
  beside?: Beside;
  busy?: boolean;
  children: ReactNode;
}) {
  return (
    <div aria-busy={busy} className='flex min-h-0 flex-1 flex-col'>
      {(beside || busy) && (
        <div className='flex h-12 shrink-0 items-center px-4'>
          {busy && <Skeleton className='w-40' />}
          {beside && <CloseButton onClose={beside.onClose} />}
        </div>
      )}
      {children}
    </div>
  );
}

function CloseButton({ onClose }: { onClose: () => void }) {
  return (
    <IconButton className='ml-auto' label='Close' onClick={onClose}>
      <X aria-hidden='true' />
    </IconButton>
  );
}

function newest(
  stored: ReturnType<typeof useArtifact>['data'],
  made: Shown | undefined
) {
  if (stored === null || !made || (stored && stored.version >= made.version)) {
    return stored;
  }

  const { html, kit, title, version } = made;

  return { content: html, kit, title, version };
}

export function AppView({
  artifactId,
  beside,
  conversationId,
}: {
  artifactId: string;
  beside?: Beside;
  conversationId: number;
}) {
  const artifact = useArtifact(conversationId, artifactId);

  const latest = newest(artifact.data, beside?.made);

  const [draft, setDraft] = useDraft(conversationId);
  const [, setQuotes] = useQuotes(conversationId);
  const [picking, setPicking] = useState(false);
  const [pointed, setPointed] = useState(0);

  const [view, setView] = useState<View>({
    changing: draft !== '',
    kind: 'latest',
  });

  const changing = view.kind !== 'past' && view.changing;
  const tweaked = view.kind === 'tweaking' ? view.values : undefined;

  const past = useArtifactVersion(
    conversationId,
    artifactId,
    view.kind === 'past' ? view.version : undefined
  );

  const restore = useRestoreVersion(conversationId, artifactId);

  const shown = past.data ?? latest;

  const guest = artifact.data?.guest === true;
  const chatless = artifact.data?.chat === false;

  const html = useLibraryImages(
    shown?.content ?? '',
    conversationId,
    chatless ? artifactId : undefined
  );

  const save = useSaveTweaks(conversationId, artifactId);

  const { status } = useAppStatus(conversationId, artifactId);
  const from = useSeenVersion(conversationId, artifactId);

  const chat = useConversationSummary(conversationId).data;
  const owned = artifact.data?.owned !== false;
  const changeable = owned && !chatless;

  const onCall = useMemo(
    () => artifactCalls(conversationId, artifactId, !owned),
    [artifactId, conversationId, owned]
  );

  const download = useDownloadApp();

  const onWatch = useSaves(conversationId, artifactId);

  const onPreview = useMemo(() => previewCalls(onCall), [onCall]);

  const { errors, held, onError, onHeld } = useAppErrors(shown?.version);
  const onSettled = useAppTrial(
    conversationId,
    { id: artifactId, version: shown?.version },
    errors,
    beside?.updating === true
  );
  const queryClient = useQueryClient();
  const running = chat?.running === true;
  const inPane = beside !== undefined;

  useEffect(
    () =>
      running && !inPane
        ? () => {
            void refreshAgentWrites(queryClient);
          }
        : undefined,
    [inPane, queryClient, running]
  );

  useEffect(() => {
    if (!picking) {
      return undefined;
    }

    const cancel = ({ key }: KeyboardEvent) => {
      if (key === 'Escape') {
        setPicking(false);
      }
    };

    window.addEventListener('keydown', cancel);

    return () => window.removeEventListener('keydown', cancel);
  }, [picking]);

  const setChanging = (next: boolean) =>
    setView((current) =>
      current.kind === 'past'
        ? { changing: next, kind: 'latest' }
        : { ...current, changing: next }
    );

  const leavePast = () =>
    setView((current) =>
      current.kind === 'past'
        ? { changing: draft !== '', kind: 'latest' }
        : current
    );

  const onSave = (values: TweakValues) =>
    save.mutate(values, {
      onSuccess: () =>
        setView((current) =>
          current.kind === 'tweaking' && current.values === values
            ? { changing: current.changing, kind: 'latest' }
            : current
        ),
    });

  const onSend = changeable
    ? (message: string) => {
        setDraft((current) => addToDraft(current, message));
        setChanging(true);
      }
    : undefined;

  if (!latest && artifact.isLoadingError) {
    return (
      <Placeholder beside={beside}>
        <div className='flex flex-1 items-center justify-center px-6'>
          <LoadError onRetry={() => artifact.refetch()} subject='this app' />
        </div>
      </Placeholder>
    );
  }

  if (latest === null) {
    return (
      <Placeholder beside={beside}>
        <Unavailable subject='app' />
      </Placeholder>
    );
  }

  if (!latest || html === undefined) {
    return (
      <Placeholder beside={beside} busy>
        <div className='flex-1 p-4'>
          <Skeleton className='size-full rounded-card' />
        </div>
      </Placeholder>
    );
  }

  const { version } = latest;
  const { kit, title } = shown ?? latest;

  const showing =
    view.kind === 'past' && !past.isPending ? view.version : version;

  const old = showing !== version;

  const noted = beside?.updating ? 'Updating' : status;

  const Heading = beside ? 'h2' : 'h1';

  const pointable = changeable && !old;

  const onPicked = (part: AppPart) => {
    setPicking(false);
    setQuotes((current) => [...current, partQuote(latest.title, part)]);
    setPointed((count) => count + 1);

    if (beside) {
      beside.focusComposer();
    } else {
      setChanging(true);
    }
  };

  const composing = chat && owned && changing && !old && !beside;
  const tweaks = owned && !old ? (readTweaks(latest.content) ?? []) : [];

  return (
    <div className='flex min-h-0 flex-1 flex-col'>
      <header className='flex h-12 shrink-0 items-center gap-2 px-4'>
        <Heading className='truncate text-sm font-medium'>{title}</Heading>
        {from !== undefined && !chatless && (
          <VersionMenu
            artifactId={artifactId}
            conversationId={conversationId}
            from={Math.min(from ?? showing, showing)}
            onSelect={(next) =>
              setView(
                next === version
                  ? { changing, kind: 'latest' }
                  : { kind: 'past', version: next }
              )
            }
            shown={showing}
            version={version}
          />
        )}
        <StatusNote>
          {picking && pointable ? 'Choose a part to change' : noted}
        </StatusNote>
        <div className='ml-auto flex items-center gap-1 pointer-coarse:gap-3'>
          {pointable && (
            <IconButton
              aria-pressed={picking}
              label='Point at a part'
              onClick={() => setPicking(!picking)}
            >
              <SquareMousePointer aria-hidden='true' />
            </IconButton>
          )}
          {tweaks.length > 0 && (
            <IconButton
              aria-pressed={tweaked !== undefined}
              label='Tweak app'
              onClick={() =>
                setView(
                  tweaked
                    ? { changing, kind: 'latest' }
                    : { changing, kind: 'tweaking', values: {} }
                )
              }
            >
              <SlidersHorizontal aria-hidden='true' />
            </IconButton>
          )}
          {beside ? (
            <>
              <IconButton asChild label='Open as page'>
                <Link
                  params={{ artifactId, conversationId }}
                  to='/apps/$conversationId/$artifactId'
                >
                  <AppWindow aria-hidden='true' />
                </Link>
              </IconButton>
              <CloseButton onClose={beside.onClose} />
            </>
          ) : (
            <>
              {changeable && !old && (
                <IconButton
                  aria-pressed={changing}
                  label='Change app'
                  onClick={() => setChanging(!changing)}
                >
                  <Pencil aria-hidden='true' />
                </IconButton>
              )}
              {!chatless && (
                <IconButton asChild label='Open chat'>
                  <Link params={{ id: conversationId }} to='/c/$id'>
                    <MessageSquare aria-hidden='true' />
                  </Link>
                </IconButton>
              )}
              {owned && (
                <AppProjectMenu
                  artifactId={artifactId}
                  conversationId={conversationId}
                />
              )}
              <AppMenu
                app={{ artifactId, conversationId, title: latest.title }}
                guest={guest}
                onDownload={
                  past.isLoadingError
                    ? undefined
                    : () => download.mutate({ html, kit, title })
                }
                owned={owned}
              />
            </>
          )}
        </div>
      </header>
      {tweaked && tweaks.length > 0 && (
        <AppTweaks
          onCancel={() => setView({ changing, kind: 'latest' })}
          onChange={(values) => setView({ changing, kind: 'tweaking', values })}
          onSave={() => onSave(tweaked)}
          saving={save.isPending || running}
          tweaks={tweaks}
          values={tweaked}
        />
      )}
      {old && (
        <VersionBar
          onLatest={leavePast}
          onRestore={
            owned
              ? () => restore.mutate(showing, { onSuccess: leavePast })
              : undefined
          }
          restoring={restore.isPending || running}
          version={showing}
        />
      )}
      {past.isLoadingError ? (
        <div className='flex flex-1 items-center justify-center px-6'>
          <LoadError
            onRetry={() => past.refetch()}
            subject={`version ${showing}`}
          />
        </div>
      ) : (
        <>
          <div
            className={cn(
              'min-h-0 flex-1 px-4',
              composing ? 'pb-4' : 'pb-safe-4'
            )}
          >
            <SandboxFrame
              fill
              html={html}
              kit={kit}
              onCall={old ? onPreview : onCall}
              onError={onError}
              onHeld={onHeld}
              onPicked={onPicked}
              onSend={old ? undefined : onSend}
              onSettled={onSettled}
              onWatch={onWatch}
              past={old}
              picking={picking && pointable}
              title={title}
              tweaks={tweaked}
            />
          </div>
          <AppErrors
            errors={errors}
            held={held}
            onFix={old ? undefined : onSend}
            title={title}
          />
        </>
      )}
      {composing && (
        <AppComposer
          conversationId={conversationId}
          pointed={pointed}
          running={running}
          shared={Boolean(chat.shared)}
          title={title}
        />
      )}
    </div>
  );
}
