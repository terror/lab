import {
  MotionSidebarRow,
  useRowPresence,
} from '@/components/sidebar/sidebar-row';
import { Dot } from '@/components/ui/dot';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { IconButton } from '@/components/ui/icon-button';
import { usePeeking } from '@/components/ui/peek';
import {
  type PinnedApp,
  useMoveApp,
  usePin,
  usePinUpdate,
} from '@/lib/data/app-pins';
import { useArtifactActivity } from '@/lib/data/artifact-calls';
import { useConversationSummary } from '@/lib/data/conversations';
import { useHint } from '@/lib/data/hints';
import { useProjects } from '@/lib/data/projects';
import { usePath } from '@/lib/location';
import { useMediaQuery } from '@/lib/media';
import { cn } from '@/lib/utils';
import { Link } from '@tanstack/react-router';
import { FolderInput, FolderMinus } from 'lucide-react';
import { useEffect, useState } from 'react';

export function AppLink({ app }: { app: PinnedApp }) {
  const path = usePath();
  const presence = useRowPresence();

  const active = path === `/apps/${app.conversationId}/${app.artifactId}`;

  const fresh = app.seenVersion !== null && app.seenVersion < app.version;

  return (
    <MotionSidebarRow
      {...presence}
      asChild
      className={cn(fresh && 'font-medium')}
      selected={active}
      status={fresh && <Dot tone='attention' />}
    >
      <Link
        aria-current={active ? 'page' : undefined}
        params={{
          artifactId: app.artifactId,
          conversationId: app.conversationId,
        }}
        to='/apps/$conversationId/$artifactId'
      >
        <span className='truncate'>{app.title}</span>
        {fresh && <span className='sr-only'>Updated</span>}
      </Link>
    </MotionSidebarRow>
  );
}

const SAVED_MS = 1500;

const FIRST_SAVED_MS = 5000;

const SAVED_COOLDOWN_MS = 10_000;

type SavedNote =
  | { kind: 'cooling' | 'saved'; writes: number }
  | { kind: 'idle' };

function useSaved(writes: number, asking: boolean) {
  const [seen, setSeen] = useState(writes);
  const [note, setNote] = useState<SavedNote>({ kind: 'idle' });
  const wide = useMediaQuery('(min-width: 640px)');

  if (writes !== seen) {
    setSeen(writes);

    setNote({ kind: note.kind === 'cooling' ? 'cooling' : 'saved', writes });
  }

  const saved = note.kind === 'saved';

  const { pending, retire, show } = useHint(
    'first-save',
    saved && !asking && wide
  );

  useEffect(() => {
    if (note.kind !== 'saved') {
      return undefined;
    }

    const timer = setTimeout(
      () => {
        setNote({ kind: 'cooling', writes: note.writes });

        if (show) {
          retire();
        }
      },
      show ? FIRST_SAVED_MS : SAVED_MS
    );

    return () => clearTimeout(timer);
  }, [note, retire, show]);

  useEffect(() => {
    if (note.kind !== 'cooling') {
      return undefined;
    }

    const timer = setTimeout(
      () => setNote({ kind: 'idle' }),
      SAVED_COOLDOWN_MS
    );

    return () => clearTimeout(timer);
  }, [note]);

  return { first: saved && show, saved: saved && !pending };
}

function statusText({
  asking,
  first,
  saved,
}: {
  asking: boolean;
  first: boolean;
  saved: boolean;
}) {
  if (asking) {
    return 'Asking Lab';
  }

  if (!saved) {
    return undefined;
  }

  return first ? 'Saved. It’ll be here next time.' : 'Saved';
}

type AppPlace = { artifactId: string; conversationId: number };

export function useAppStatus(
  conversationId: number | undefined,
  artifactId: string
) {
  const activity = useArtifactActivity(conversationId, artifactId);
  const asking = usePeeking(activity.asking > 0);
  const { first, saved } = useSaved(activity.saved, asking);

  return { asking, status: statusText({ asking, first, saved }) };
}

export function useSeenVersion(conversationId: number, artifactId: string) {
  const pin = usePin(conversationId, artifactId);
  const { see } = usePinUpdate(conversationId, artifactId);
  const [from, setFrom] = useState<number | null>();

  const seen = pin.data?.seenVersion;
  const version = pin.data?.version;

  if (pin.isSuccess && from === undefined) {
    setFrom(seen ?? null);
  }

  const behind =
    version !== undefined && seen !== undefined && (seen ?? 0) < version;

  const { mutate } = see;

  useEffect(() => {
    if (behind) {
      mutate();
    }
  }, [behind, mutate]);

  return from;
}

export function MarkSeen({ artifactId, conversationId }: AppPlace) {
  useSeenVersion(conversationId, artifactId);

  return null;
}

function useCanAddToProject(conversationId: number) {
  const projects = useProjects();

  const summary = useConversationSummary(conversationId);

  return (
    summary.data?.owned !== false && (projects.data?.projects.length ?? 0) > 0
  );
}

function ProjectItems({ artifactId, conversationId }: AppPlace) {
  const pin = usePin(conversationId, artifactId);
  const projects = useProjects();
  const move = useMoveApp(conversationId, artifactId);

  const projectId = pin.data?.projectId ?? null;

  const moveTo = (to: number | null) => {
    if (to !== projectId) {
      move.mutate({ from: projectId, to });
    }
  };

  return (
    <>
      <DropdownMenuRadioGroup
        onValueChange={(value) => moveTo(Number(value))}
        value={projectId === null ? '' : String(projectId)}
      >
        {projects.data?.projects.map((project) => (
          <DropdownMenuRadioItem key={project.id} value={String(project.id)}>
            <span className='truncate'>{project.name}</span>
          </DropdownMenuRadioItem>
        ))}
      </DropdownMenuRadioGroup>
      {projectId !== null && (
        <>
          <DropdownMenuSeparator />
          <DropdownMenuItem onSelect={() => moveTo(null)}>
            <FolderMinus aria-hidden='true' />
            Remove from project
          </DropdownMenuItem>
        </>
      )}
    </>
  );
}

export function AppProjectMenu(app: AppPlace) {
  if (!useCanAddToProject(app.conversationId)) {
    return null;
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <IconButton label='Add to project'>
          <FolderInput aria-hidden='true' />
        </IconButton>
      </DropdownMenuTrigger>
      <DropdownMenuContent align='end' className='max-h-80 overflow-y-auto'>
        <DropdownMenuLabel>Add to project</DropdownMenuLabel>
        <ProjectItems {...app} />
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function AppProjectSubmenu(app: AppPlace) {
  if (!useCanAddToProject(app.conversationId)) {
    return null;
  }

  return (
    <DropdownMenuSub>
      <DropdownMenuSubTrigger>
        <FolderInput aria-hidden='true' />
        Add to project
      </DropdownMenuSubTrigger>
      <DropdownMenuSubContent className='max-h-80 overflow-y-auto'>
        <ProjectItems {...app} />
      </DropdownMenuSubContent>
    </DropdownMenuSub>
  );
}
