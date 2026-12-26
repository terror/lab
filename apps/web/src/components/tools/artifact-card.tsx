import { AppErrors, useAppErrors } from '@/components/artifacts/app-errors';
import {
  AppProjectMenu,
  useAppStatus,
  useSeenVersion,
} from '@/components/artifacts/artifact-apps';
import { useDownloadApp } from '@/components/artifacts/download';
import { keptHeight } from '@/components/artifacts/frame-height';
import {
  type FrameCall,
  SandboxFrame,
} from '@/components/artifacts/sandbox-frame';
import { Card } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { IconButton } from '@/components/ui/icon-button';
import { Peek } from '@/components/ui/peek';
import { Sigil } from '@/components/ui/sigil';
import { Skeleton } from '@/components/ui/skeleton';
import { StatusNote } from '@/components/ui/status-note';
import { ReadOnly } from '@/lib/chat/read-only';
import { appSeed, artifactCalls, useArtifact } from '@/lib/data/artifacts';
import { addToDraft, useDraft } from '@/lib/data/conversations';
import { useLibraryImages } from '@/lib/data/library';
import { useMoment } from '@/lib/feel/moment';
import { APP_KIT } from '@lab/server/app-kit';
import { Link } from '@tanstack/react-router';
import { AppWindow, Code, Download, Eye, Maximize2 } from 'lucide-react';
import { useContext, useEffect, useMemo, useRef, useState } from 'react';

import { PreviewCode } from './previews';
import { ToolConversation } from './types';

export type Shown = {
  html: string;
  id: string;
  kit?: number;
  title: string;
  version: number;
};

const PREVIEW_HEIGHT = 360;

const PREVIEW_INTERVAL = 400;

function useThrottled(value: string) {
  const [throttled, setThrottled] = useState(value);
  const latest = useRef(value);

  useEffect(() => {
    latest.current = value;
  }, [value]);

  useEffect(() => {
    const timer = setInterval(
      () => setThrottled(latest.current),
      PREVIEW_INTERVAL
    );

    return () => clearInterval(timer);
  }, []);

  return throttled;
}

const built = new Set<string>();

const CELL_CHARACTERS = 600;

function BuildingFace({ id, length }: { id?: string; length: number }) {
  const conversationId = useContext(ToolConversation);
  const face = useMoment('apps.face').on;

  if (conversationId === undefined || !id || !face) {
    return undefined;
  }

  return (
    <Sigil
      filled={Math.floor(length / CELL_CHARACTERS) + 1}
      kind='app'
      seed={appSeed(conversationId, id)}
    />
  );
}

function painted(html: string) {
  return (
    html
      .replaceAll(/<(script|style|title)\b[^]*?(?:<\/\1>|$)/gi, '')
      .replaceAll(/<[^>]*(?:>|$)/g, '')
      .trim() !== ''
  );
}

function Working({ artifact }: { artifact: Shown }) {
  const conversationId = useContext(ToolConversation);

  const readOnly = useContext(ReadOnly);

  const html = useLibraryImages(artifact.html, conversationId);

  const onCall = useMemo(
    () =>
      conversationId === undefined
        ? undefined
        : artifactCalls(conversationId, artifact.id, readOnly),
    [artifact.id, conversationId, readOnly]
  );

  return (
    <div style={{ height: PREVIEW_HEIGHT }}>
      {html !== undefined && (
        <SandboxFrame
          fill
          html={html}
          kit={artifact.kit}
          onCall={onCall}
          title={artifact.title}
        />
      )}
    </div>
  );
}

function Draft({ html, title }: { html: string; title: string }) {
  const partial = useThrottled(html);

  return painted(partial) ? (
    <SandboxFrame
      height={PREVIEW_HEIGHT}
      html={partial}
      kit={APP_KIT}
      preview
      scripts={false}
      title={`${title} preview`}
    />
  ) : (
    <Skeleton className='rounded-card' style={{ height: PREVIEW_HEIGHT }} />
  );
}

export function Building({
  callId,
  html,
  id,
  title,
  working,
}: {
  callId: string;
  html: string;
  id?: string;
  title: string;
  working?: Shown;
}) {
  useEffect(() => {
    built.add(callId);
  }, [callId]);

  return (
    <Card className='gap-0 overflow-hidden p-0' variant='inset'>
      <div className='flex items-center gap-2 px-4 py-3 text-sm text-muted-foreground'>
        <BuildingFace id={id} length={html.length} />
        <span className='truncate'>
          {working ? 'Updating' : 'Building'} {title}
        </span>
        {html.length > 0 && (
          <span className='ml-auto tabular-nums'>
            {html.length.toLocaleString()} characters
          </span>
        )}
      </div>
      <div className='px-4 pb-4'>
        {working ? (
          <Working artifact={working} />
        ) : (
          <Draft html={html} title={title} />
        )}
      </div>
    </Card>
  );
}

export function Superseded({ artifact }: { artifact: Shown }) {
  const [showCode, setShowCode] = useState(false);

  return (
    <div className='flex flex-col gap-2'>
      <div className='flex items-center gap-2 text-sm text-muted-foreground'>
        <span className='truncate'>
          {artifact.title} · version {artifact.version} · updated below
        </span>
        <IconButton
          label={showCode ? 'Hide code' : 'Show code'}
          onClick={() => setShowCode(!showCode)}
          size='icon-sm'
        >
          <Code aria-hidden='true' />
        </IconButton>
      </div>
      {showCode && <PreviewCode>{artifact.html}</PreviewCode>}
    </div>
  );
}

function FullScreen({
  artifact,
  onCall,
  onClose,
  onError,
  onSend,
  status,
}: {
  artifact: Shown;
  onCall?: FrameCall;
  onClose: () => void;
  onError: (message: string) => void;
  onSend?: (text: string) => void;
  status?: string;
}) {
  const html = useLibraryImages(artifact.html, useContext(ToolConversation));

  return (
    <Dialog onOpenChange={(open) => !open && onClose()} open>
      <DialogContent
        className='flex flex-col gap-3'
        onOpenAutoFocus={(event) => {
          event.preventDefault();

          if (event.currentTarget instanceof HTMLElement) {
            event.currentTarget.focus();
          }
        }}
        style={{ height: '90dvh', maxWidth: 'min(72rem, calc(100vw - 2rem))' }}
      >
        <DialogHeader>
          <div className='flex min-w-0 items-center gap-2'>
            <DialogTitle className='truncate'>{artifact.title}</DialogTitle>
            <StatusNote>{status}</StatusNote>
          </div>
          <DialogDescription className='sr-only'>
            Full screen view of the app
          </DialogDescription>
        </DialogHeader>
        <div className='min-h-0 flex-1'>
          {html !== undefined && (
            <SandboxFrame
              fill
              html={html}
              kit={artifact.kit}
              onCall={onCall}
              onError={onError}
              onSend={onSend}
              title={artifact.title}
            />
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

function useCurrent(made: Shown): Shown {
  const current = useArtifact(useContext(ToolConversation), made.id).data;

  return current && current.version >= made.version
    ? { ...current, html: current.content, id: made.id }
    : made;
}

export function Live({
  artifact: made,
  callId,
}: {
  artifact: Shown;
  callId: string;
}) {
  const artifact = useCurrent(made);
  const [arrival] = useState(() => built.has(callId));
  const develop = useMoment('apps.develop').on;
  const glide = useMoment('apps.glide').on;
  const peek = useMoment('apps.peek').on;
  const [showCode, setShowCode] = useState(false);
  const [fullScreen, setFullScreen] = useState(false);
  const { errors, onError } = useAppErrors(artifact.version);
  const download = useDownloadApp();

  const conversationId = useContext(ToolConversation);
  const [, setDraft] = useDraft(conversationId ?? 'new');
  const readOnly = useContext(ReadOnly);
  const { asking, status } = useAppStatus(conversationId, artifact.id);

  useSeenVersion(conversationId, artifact.id);

  const onCall = useMemo(
    () =>
      conversationId === undefined
        ? undefined
        : artifactCalls(conversationId, artifact.id, readOnly),
    [artifact.id, conversationId, readOnly]
  );

  const onSend = readOnly
    ? undefined
    : (message: string) => setDraft((current) => addToDraft(current, message));

  const room = useRef<HTMLDivElement>(null);
  const changed = useRef(false);
  const [reload, setReload] = useState<{ count: number; height?: number }>({
    count: 0,
  });

  const onFullScreenCall =
    onCall &&
    ((method: string, args: unknown, active: boolean) => {
      if (method === 'store.set' || method === 'store.delete') {
        changed.current = true;
      }

      return onCall(method, args, active);
    });

  const closeFullScreen = () => {
    setFullScreen(false);

    if (changed.current) {
      changed.current = false;

      const height = room.current?.offsetHeight || undefined;

      setReload(({ count }) => ({ count: count + 1, height }));
    }
  };

  const { title, version } = artifact;

  const html = useLibraryImages(artifact.html, conversationId);

  const place =
    conversationId === undefined
      ? undefined
      : appSeed(conversationId, artifact.id);

  useEffect(() => {
    built.delete(callId);
  }, [callId]);

  return (
    <section aria-label={title} className='group/artifact relative'>
      <Peek className='right-4' rise={peek} shown={asking} />
      <Card className='gap-0 overflow-hidden p-0' variant='inset'>
        <header className='flex items-center gap-2 px-4 py-2'>
          <h3 className='truncate text-sm font-medium'>{title}</h3>
          {version > 1 && (
            <span className='text-xs text-muted-foreground'>v{version}</span>
          )}
          <StatusNote>{status}</StatusNote>
          <div className='ml-auto flex items-center gap-1 hover-reveal group-focus-within/artifact:opacity-100 group-hover/artifact:opacity-100'>
            <IconButton
              label={showCode ? 'Show preview' : 'Show code'}
              onClick={() => setShowCode(!showCode)}
              size='icon-sm'
            >
              {showCode ? (
                <Eye aria-hidden='true' />
              ) : (
                <Code aria-hidden='true' />
              )}
            </IconButton>
            <IconButton
              label='Download'
              onClick={() =>
                download.mutate({
                  html: html ?? artifact.html,
                  kit: artifact.kit,
                  title,
                })
              }
              size='icon-sm'
            >
              <Download aria-hidden='true' />
            </IconButton>
            <IconButton
              label='Full screen'
              onClick={() => setFullScreen(true)}
              size='icon-sm'
            >
              <Maximize2 aria-hidden='true' />
            </IconButton>
            {conversationId !== undefined && (
              <>
                <IconButton asChild label='Open as page' size='icon-sm'>
                  <Link
                    params={{ artifactId: artifact.id, conversationId }}
                    to='/apps/$conversationId/$artifactId'
                  >
                    <AppWindow aria-hidden='true' />
                  </Link>
                </IconButton>
                <AppProjectMenu
                  artifactId={artifact.id}
                  conversationId={conversationId}
                  size='icon-sm'
                />
              </>
            )}
          </div>
        </header>
        <div className='px-4 pb-4'>
          {showCode && <PreviewCode>{artifact.html}</PreviewCode>}
          <div
            hidden={showCode}
            ref={room}
            style={{
              minHeight: html === undefined ? keptHeight(place) : undefined,
            }}
          >
            {html !== undefined && (
              <SandboxFrame
                key={reload.count}
                arriving={arrival && develop && reload.count === 0}
                from={reload.height ?? (arrival ? PREVIEW_HEIGHT : undefined)}
                glide={glide}
                html={html}
                kit={artifact.kit}
                onCall={onCall}
                onError={onError}
                onSend={onSend}
                place={place}
                title={title}
              />
            )}
          </div>
        </div>
        <AppErrors errors={errors} onFix={onSend} title={title} />
        {fullScreen && (
          <FullScreen
            artifact={artifact}
            onCall={onFullScreenCall}
            onClose={closeFullScreen}
            onError={onError}
            onSend={
              onSend &&
              ((message) => {
                onSend(message);
                closeFullScreen();
              })
            }
            status={status}
          />
        )}
      </Card>
    </section>
  );
}
