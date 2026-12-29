import {
  AppErrors,
  useAppErrors,
  useAppTrial,
} from '@/components/artifacts/app-errors';
import { AppTest } from '@/components/artifacts/app-test';
import type { Shown } from '@/components/artifacts/app-view';
import {
  AppProjectSubmenu,
  MarkSeen,
  useAppStatus,
} from '@/components/artifacts/artifact-apps';
import { useDownloadApp } from '@/components/artifacts/download';
import { keptHeight } from '@/components/artifacts/frame-height';
import { MIN_HEIGHT, SandboxFrame } from '@/components/artifacts/sandbox-frame';
import { Options } from '@/components/shared/options';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { DropdownMenuItem } from '@/components/ui/dropdown-menu';
import { IconButton } from '@/components/ui/icon-button';
import { Peek } from '@/components/ui/peek';
import { Sigil } from '@/components/ui/sigil';
import { Skeleton } from '@/components/ui/skeleton';
import { StatusNote } from '@/components/ui/status-note';
import { ReadOnly } from '@/lib/chat/read-only';
import { ToolConversation } from '@/lib/chat/tool-history';
import { artifactCalls, useSaves } from '@/lib/data/artifact-calls';
import { appSeed } from '@/lib/data/artifact-ids';
import { refreshArtifact, useArtifact } from '@/lib/data/artifacts';
import { addToDraft, useDraft } from '@/lib/data/drafts';
import { useLibraryImages } from '@/lib/data/library';
import { useMoment } from '@/lib/feel/moment';
import { APP_KIT } from '@lab/app-kit/kit';
import { useQueryClient } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { AppWindow, Code, Download, Eye } from 'lucide-react';
import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';

import { PreviewCode } from './previews';

export const OpenApp = createContext<
  { open: (id: string) => void; shown: string | undefined } | undefined
>(undefined);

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

  const onWatch = useSaves(conversationId, artifact.id);

  return (
    <div style={{ height: PREVIEW_HEIGHT }}>
      {html !== undefined && (
        <SandboxFrame
          fill
          html={html}
          kit={artifact.kit}
          onCall={onCall}
          onWatch={onWatch}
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
  const shown = useContext(OpenApp)?.shown;

  const beside = working !== undefined && working.id === shown;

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
      {!beside && (
        <div className='px-4 pb-4'>
          {working ? (
            <Working artifact={working} />
          ) : (
            <Draft html={html} title={title} />
          )}
        </div>
      )}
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

function useCurrent(made: Shown): Shown | null {
  const current = useArtifact(useContext(ToolConversation), made.id).data;

  if (current === null) {
    return null;
  }

  return current && current.version >= made.version
    ? { ...current, html: current.content, id: made.id }
    : made;
}

function Beside({
  artifact,
  place,
}: {
  artifact: Shown;
  place: ReturnType<typeof appSeed>;
}) {
  const { title, version } = artifact;

  return (
    <Card
      className='flex-row items-center gap-2 px-4 py-3 text-sm'
      variant='inset'
    >
      <Sigil kind='app' seed={place} />
      <span className='truncate font-medium'>{title}</span>
      {version > 1 && (
        <span className='text-xs text-muted-foreground'>v{version}</span>
      )}
      <span className='ml-auto shrink-0 text-muted-foreground'>
        Open beside this chat
      </span>
    </Card>
  );
}

function OpenButton({
  artifactId,
  conversationId,
}: {
  artifactId: string;
  conversationId: number;
}) {
  const opener = useContext(OpenApp);

  return opener ? (
    <Button onClick={() => opener.open(artifactId)} size='sm' variant='outline'>
      Open beside
    </Button>
  ) : (
    <Button asChild size='sm' variant='outline'>
      <Link
        params={{ artifactId, conversationId }}
        to='/apps/$conversationId/$artifactId'
      >
        Open
      </Link>
    </Button>
  );
}

function Preview({
  artifact,
  callId,
  trying,
}: {
  artifact: Shown;
  callId: string;
  trying: boolean;
}) {
  const [arrival] = useState(() => built.has(callId));
  const develop = useMoment('apps.develop').on;
  const glide = useMoment('apps.glide').on;
  const peek = useMoment('apps.peek').on;
  const [showCode, setShowCode] = useState(false);
  const { errors, held, onError, onHeld } = useAppErrors(artifact.version);
  const download = useDownloadApp();

  const conversationId = useContext(ToolConversation);
  const onSettled = useAppTrial(conversationId, artifact, errors, trying);
  const opener = useContext(OpenApp);
  const [, setDraft] = useDraft(conversationId ?? 'new');
  const readOnly = useContext(ReadOnly);
  const { asking, status } = useAppStatus(conversationId, artifact.id);

  const onCall = useMemo(
    () =>
      conversationId === undefined
        ? undefined
        : artifactCalls(conversationId, artifact.id, readOnly),
    [artifact.id, conversationId, readOnly]
  );

  const onWatch = useSaves(conversationId, artifact.id);

  const onSend = readOnly
    ? undefined
    : (message: string) => setDraft((current) => addToDraft(current, message));

  const { title, version } = artifact;

  const html = useLibraryImages(artifact.html, conversationId);

  const place =
    conversationId === undefined
      ? undefined
      : appSeed(conversationId, artifact.id);

  return (
    <section aria-label={title} className='relative'>
      {conversationId !== undefined && (
        <MarkSeen artifactId={artifact.id} conversationId={conversationId} />
      )}
      <Peek className='right-4' rise={peek} shown={asking} />
      <Card className='gap-0 overflow-hidden p-0' variant='inset'>
        <header className='flex items-center gap-2 px-4 py-2'>
          <h3 className='truncate text-sm font-medium'>{title}</h3>
          {version > 1 && (
            <span className='text-xs text-muted-foreground'>v{version}</span>
          )}
          <StatusNote>{status}</StatusNote>
          <div className='ml-auto flex items-center gap-1'>
            {conversationId !== undefined && (
              <OpenButton
                artifactId={artifact.id}
                conversationId={conversationId}
              />
            )}
            <Options name={title}>
              <DropdownMenuItem onSelect={() => setShowCode(!showCode)}>
                {showCode ? (
                  <Eye aria-hidden='true' />
                ) : (
                  <Code aria-hidden='true' />
                )}
                {showCode ? 'Show preview' : 'Show code'}
              </DropdownMenuItem>
              <DropdownMenuItem
                onSelect={() =>
                  download.mutate({
                    html: html ?? artifact.html,
                    kit: artifact.kit,
                    title,
                  })
                }
              >
                <Download aria-hidden='true' />
                Download
              </DropdownMenuItem>
              {conversationId !== undefined && (
                <>
                  {opener && (
                    <DropdownMenuItem asChild>
                      <Link
                        params={{ artifactId: artifact.id, conversationId }}
                        to='/apps/$conversationId/$artifactId'
                      >
                        <AppWindow aria-hidden='true' />
                        Open as page
                      </Link>
                    </DropdownMenuItem>
                  )}
                  <AppProjectSubmenu
                    artifactId={artifact.id}
                    conversationId={conversationId}
                  />
                </>
              )}
            </Options>
          </div>
        </header>
        <div className='px-4 pb-4'>
          {showCode && <PreviewCode>{artifact.html}</PreviewCode>}
          <div
            hidden={showCode}
            style={{
              minHeight:
                html === undefined
                  ? (keptHeight(place) ?? MIN_HEIGHT)
                  : undefined,
            }}
          >
            {html !== undefined && (
              <SandboxFrame
                arriving={arrival && develop}
                from={arrival ? PREVIEW_HEIGHT : undefined}
                glide={glide}
                html={html}
                kit={artifact.kit}
                onCall={onCall}
                onError={onError}
                onHeld={onHeld}
                onSend={onSend}
                onSettled={onSettled}
                onWatch={onWatch}
                place={place}
                title={title}
              />
            )}
          </div>
        </div>
        <AppErrors errors={errors} held={held} onFix={onSend} title={title} />
      </Card>
    </section>
  );
}

export function Live({
  artifact: made,
  callId,
  test,
  trying,
}: {
  artifact: Shown;
  callId: string;
  test: unknown;
  trying: boolean;
}) {
  const artifact = useCurrent(made);
  const conversationId = useContext(ToolConversation);
  const opener = useContext(OpenApp);
  const queryClient = useQueryClient();

  const beside = opener?.shown === made.id;

  useEffect(() => {
    built.delete(callId);
  }, [callId]);

  useEffect(() => {
    if (trying && beside) {
      void refreshArtifact(queryClient, conversationId, made.id);
    }
  }, [beside, conversationId, made.id, queryClient, trying]);

  if (!artifact) {
    return (
      <p className='text-sm text-muted-foreground'>{made.title} was deleted.</p>
    );
  }

  return (
    <>
      {trying && conversationId !== undefined && test !== undefined && (
        <AppTest artifact={made} conversationId={conversationId} test={test} />
      )}
      {conversationId !== undefined && beside ? (
        <Beside
          artifact={artifact}
          place={appSeed(conversationId, artifact.id)}
        />
      ) : (
        <Preview artifact={artifact} callId={callId} trying={trying} />
      )}
    </>
  );
}
