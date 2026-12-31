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
import { useToolConversation } from '@/lib/chat/tool-history';
import { useAppFrame } from '@/lib/data/app-frame';
import { appSeed } from '@/lib/data/artifact-ids';
import { refreshArtifact, useArtifact } from '@/lib/data/artifacts';
import { addToDraft, useDraft } from '@/lib/data/drafts';
import { useMoment } from '@/lib/feel/moment';
import { APP_KIT } from '@lab/app-kit/kit';
import { useQueryClient } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { AppWindow, Code, Download, Eye } from 'lucide-react';
import { createContext, useContext, useEffect, useRef, useState } from 'react';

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
  const conversationId = useToolConversation();
  const face = useMoment('apps.face').on;

  if (!id || !face) {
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
  const conversationId = useToolConversation();

  const frame = useAppFrame({
    artifactId: artifact.id,
    conversationId,
    html: artifact.html,
    reader: useContext(ReadOnly),
  });

  return (
    <div style={{ height: PREVIEW_HEIGHT }}>
      {frame && (
        <SandboxFrame
          {...frame}
          fill
          kit={artifact.kit}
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
  const current = useArtifact(useToolConversation(), made.id).data;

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
  const { errors, held, onError, onHeld, readErrors } = useAppErrors(
    artifact.version
  );
  const download = useDownloadApp();

  const conversationId = useToolConversation();
  const onSettled = useAppTrial(conversationId, artifact, readErrors, trying);
  const opener = useContext(OpenApp);
  const [, setDraft] = useDraft(conversationId);
  const readOnly = useContext(ReadOnly);
  const { asking, status } = useAppStatus(conversationId, artifact.id);

  const frame = useAppFrame({
    artifactId: artifact.id,
    conversationId,
    html: artifact.html,
    reader: readOnly,
  });

  const onSend = readOnly
    ? undefined
    : (message: string) => setDraft((current) => addToDraft(current, message));

  const { title, version } = artifact;

  const place = appSeed(conversationId, artifact.id);

  return (
    <section aria-label={title} className='relative'>
      <MarkSeen artifactId={artifact.id} conversationId={conversationId} />
      <Peek className='right-4' rise={peek} shown={asking} />
      <Card className='gap-0 overflow-hidden p-0' variant='inset'>
        <header className='flex items-center gap-2 px-4 py-2'>
          <h3 className='truncate text-sm font-medium'>{title}</h3>
          {version > 1 && (
            <span className='text-xs text-muted-foreground'>v{version}</span>
          )}
          <StatusNote>{status}</StatusNote>
          <div className='ml-auto flex items-center gap-1'>
            <OpenButton
              artifactId={artifact.id}
              conversationId={conversationId}
            />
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
                    html: frame?.html ?? artifact.html,
                    kit: artifact.kit,
                    title,
                  })
                }
              >
                <Download aria-hidden='true' />
                Download
              </DropdownMenuItem>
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
            </Options>
          </div>
        </header>
        <div className='px-4 pb-4'>
          {showCode && <PreviewCode>{artifact.html}</PreviewCode>}
          <div
            hidden={showCode}
            style={{
              minHeight: frame ? undefined : (keptHeight(place) ?? MIN_HEIGHT),
            }}
          >
            {frame && (
              <SandboxFrame
                arriving={arrival && develop}
                from={arrival ? PREVIEW_HEIGHT : undefined}
                glide={glide}
                html={frame.html}
                kit={artifact.kit}
                on={{
                  ...frame.on,
                  error: onError,
                  held: onHeld,
                  send: onSend,
                  settled: onSettled,
                }}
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
  const conversationId = useToolConversation();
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
      {trying && test !== undefined && (
        <AppTest artifact={made} conversationId={conversationId} test={test} />
      )}
      {beside ? (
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
