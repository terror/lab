import { Editing, type EditingHandle } from '@/components/documents/editing';
import type { SaveState } from '@/components/documents/saves';
import { ConfirmDialog } from '@/components/shared/confirm-dialog';
import { LoadError } from '@/components/shared/load-error';
import { Unavailable } from '@/components/shared/unavailable';
import { VersionBar, VersionMenu } from '@/components/shared/version-menu';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { IconButton } from '@/components/ui/icon-button';
import { Skeleton } from '@/components/ui/skeleton';
import { StatusNote } from '@/components/ui/status-note';
import {
  type ChatDocument,
  type SavedVersion,
  documentsKey,
  useChatDocument,
  useRestoreDocument,
} from '@/lib/data/chat-documents';
import { documentKindFor } from '@/lib/data/documents';
import { uploadUrl } from '@/lib/data/uploads';
import { download } from '@/lib/download';
import { notifyError } from '@/lib/feel/notify';
import { usePhone } from '@/lib/media';
import type { OfficeKind } from '@/lib/office/losses';
import { useQueryClient } from '@tanstack/react-query';
import { Link, useBlocker, useParams } from '@tanstack/react-router';
import { Download, MessageSquare, Pencil } from 'lucide-react';
import { useRef, useState } from 'react';

const notes: Record<SaveState, string | undefined> = {
  clean: undefined,
  conflict: 'Not saved',
  failed: 'Couldn’t save',
  saved: 'Saved',
  saving: 'Saving',
  unsaved: 'Not saved yet',
};

type Session = {
  base: SavedVersion;
  opened: SavedVersion;
  past?: SavedVersion;
  state: SaveState;
};

function begin(version: SavedVersion): Session {
  return { base: version, opened: version, state: 'clean' };
}

function settled(state: SaveState) {
  return state === 'clean' || state === 'saved';
}

function ConflictBar({
  onCopy,
  onLatest,
}: {
  onCopy: () => void;
  onLatest: () => void;
}) {
  return (
    <output className='flex flex-wrap items-center gap-2 px-4 pb-2 text-sm text-muted-foreground'>
      <span className='mr-auto'>
        Someone else changed this file, so your last changes aren’t saved.
      </span>
      <Button onClick={onCopy} size='sm' variant='ghost'>
        Download my copy
      </Button>
      <Button onClick={onLatest} size='sm'>
        Open the latest
      </Button>
    </output>
  );
}

function OpenDocument({
  conversationId,
  document: { id, name, versions },
  kind,
  latest,
  onRefresh,
  original,
}: {
  conversationId: number;
  document: ChatDocument;
  kind: OfficeKind;
  latest: SavedVersion;
  onRefresh: ReturnType<typeof useChatDocument>['refetch'];
  original: string;
}) {
  const phone = usePhone();
  const queryClient = useQueryClient();
  const editing = useRef<EditingHandle>(null);

  const [session, setSession] = useState(() => begin(latest));
  const [started, setStarted] = useState(!phone);

  const restore = useRestoreDocument(conversationId, id);

  const { base, opened, past, state } = session;

  const open = (version: SavedVersion) => setSession(begin(version));

  const update = (change: Partial<Session>) =>
    setSession((before) =>
      before.opened === opened && before.state !== 'conflict'
        ? { ...before, ...change }
        : before
    );

  const newer = latest.savedAt > base.savedAt;

  if (newer && !past && settled(state)) {
    open(latest);
  }

  const leaving = useBlocker({
    enableBeforeUnload: () => !settled(state),
    shouldBlockFn: async () =>
      !(editing.current ? await editing.current.flush() : settled(state)),
    withResolver: true,
  });

  const current = newer ? latest : base;
  const shown = past ?? base;

  const copy = async () => {
    const content = await editing.current?.copy();

    if (content) {
      download(name, content);
    }
  };

  const openLatest = async () => {
    const { data, isError } = await onRefresh();

    const next = data?.versions[0];

    if (isError || !next) {
      notifyError('Couldn’t open the latest version. Try again.');
      return;
    }

    open(next);
  };

  const onSelect = async (number: number) => {
    if (number === shown.version) {
      return;
    }

    const chosen = versions.find(({ version }) => version === number);

    const kept =
      past || !editing.current ? base : await editing.current.flush();

    if (!kept) {
      return;
    }

    if (chosen && number !== current.version) {
      setSession((before) => ({ ...before, past: chosen }));
    } else {
      open(current);
    }
  };

  return (
    <div className='flex min-h-0 flex-1 flex-col'>
      <header className='flex h-12 shrink-0 items-center gap-2 px-4'>
        <h1 className='truncate text-sm font-medium'>{name}</h1>
        {current.version > 1 && (
          <VersionMenu
            from={shown.version}
            onSelect={(version) => void onSelect(version)}
            shown={shown.version}
            versions={versions.map(({ author, savedAt, version }) => ({
              at: savedAt,
              by: author?.name,
              version,
            }))}
          />
        )}
        <StatusNote>{past ? undefined : notes[state]}</StatusNote>
        <div className='ml-auto flex items-center gap-1 pointer-coarse:gap-3'>
          {state === 'failed' && !past && (
            <Button
              onClick={() => void editing.current?.flush()}
              size='sm'
              variant='outline'
            >
              Retry
            </Button>
          )}
          {!started && !past && (
            <Button onClick={() => setStarted(true)} size='sm'>
              <Pencil aria-hidden='true' />
              Edit
            </Button>
          )}
          <IconButton asChild label='Download'>
            <a download={name} href={uploadUrl(shown.uploadId)}>
              <Download aria-hidden='true' />
            </a>
          </IconButton>
          <IconButton asChild label='Open chat'>
            <Link params={{ id: conversationId }} to='/c/$id'>
              <MessageSquare aria-hidden='true' />
            </Link>
          </IconButton>
        </div>
      </header>
      {past && (
        <VersionBar
          onLatest={() => open(current)}
          onRestore={() =>
            restore.mutate(past.version, {
              onSuccess: (restored) =>
                setSession((before) =>
                  before.past === past ? begin(restored) : before
                ),
            })
          }
          restoring={restore.isPending}
          version={past.version}
        />
      )}
      {state === 'conflict' && !past && (
        <ConflictBar
          onCopy={() => void copy()}
          onLatest={() => void openLatest()}
        />
      )}
      <div className='relative min-h-0 flex-1 overflow-hidden'>
        <Editing
          key={`${past ? 'past' : 'latest'}:${(past ?? opened).savedAt}`}
          conversationId={conversationId}
          handle={editing}
          id={id}
          kind={kind}
          onSaved={(saved) => {
            update({ base: saved });
            void queryClient.invalidateQueries({
              queryKey: documentsKey(conversationId),
            });
          }}
          onState={(next) => update({ state: next })}
          original={original}
          paused={past !== undefined || state === 'conflict'}
          readOnly={past !== undefined || !started}
          version={past ?? opened}
        />
      </div>
      <ConfirmDialog
        action='Leave'
        description='Your last changes to this file aren’t saved and will be lost.'
        onConfirm={() => leaving.proceed?.()}
        onOpenChange={() => leaving.reset?.()}
        open={leaving.status === 'blocked'}
        title='Leave without saving?'
      />
    </div>
  );
}

export function DocumentPage() {
  const { conversationId, uploadId } = useParams({
    from: '/chat/documents/$conversationId/$uploadId',
  });

  const { data, isLoadingError, refetch } = useChatDocument(
    conversationId,
    uploadId
  );

  if (!window.isSecureContext) {
    return (
      <div className='flex flex-1 items-center justify-center px-6'>
        <EmptyState
          description='Open Lab at an https address to edit files.'
          title='Editing needs a secure connection'
        />
      </div>
    );
  }

  const kind = documentKindFor(data?.mimeType);

  if (data === null || (data && !kind) || kind === 'pdf') {
    return <Unavailable subject='file' />;
  }

  if (isLoadingError) {
    return (
      <div className='flex flex-1 items-center justify-center px-6'>
        <LoadError onRetry={refetch} subject='this file' />
      </div>
    );
  }

  const latest = data?.versions[0];

  if (!latest || !kind) {
    return (
      <div aria-busy className='flex-1 p-4'>
        <Skeleton className='size-full rounded-card' />
      </div>
    );
  }

  return (
    <OpenDocument
      key={`${conversationId}:${uploadId}`}
      conversationId={conversationId}
      document={data}
      kind={kind}
      latest={latest}
      onRefresh={refetch}
      original={uploadId}
    />
  );
}
