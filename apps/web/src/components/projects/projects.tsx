import {
  type ProjectEditing,
  ProjectDialog,
} from '@/components/projects/project-dialog';
import { ProjectFlask } from '@/components/projects/project-flask';
import { useProjectNow } from '@/components/projects/project-now';
import { LoadError } from '@/components/shared/load-error';
import { Button } from '@/components/ui/button';
import { Dot } from '@/components/ui/dot';
import { EmptyState } from '@/components/ui/empty-state';
import { LiveMark } from '@/components/ui/live-mark';
import { Page, PageHeader } from '@/components/ui/page';
import { Skeleton } from '@/components/ui/skeleton';
import { type ListedProject, useProjects } from '@/lib/data/projects';
import { emptyCopy } from '@/lib/feel/voice';
import { plural } from '@/lib/format';
import { activityLabels } from '@lab/client/chats';
import { Link, useNavigate } from '@tanstack/react-router';
import { useState } from 'react';

const grid = 'grid grid-cols-1 gap-2 @md:grid-cols-2 @2xl:grid-cols-3';

function ProjectStatus({ id }: { id: number }) {
  const { chats, runs, waiting } = useProjectNow(id);

  if (waiting.length > 0) {
    return (
      <>
        <Dot tone='attention' />
        {activityLabels.waiting}
      </>
    );
  }

  if (runs.length > 0) {
    return (
      <>
        <LiveMark className='size-4' state='thinking' />
        {activityLabels.running}
      </>
    );
  }

  return chats.length > 0 ? (
    <>
      <Dot tone='attention' />
      {activityLabels.unread}
    </>
  ) : null;
}

function ProjectTile({ project }: { project: ListedProject }) {
  return (
    <li className='grid'>
      <Link
        className='flex min-w-0 flex-col gap-6 rounded-xl bg-muted p-4 text-sm focus-ring-inset transition-colors hover:bg-accent'
        params={{ projectId: String(project.id) }}
        to='/projects/$projectId'
      >
        <span className='flex items-start justify-between gap-2'>
          <ProjectFlask className='size-10' project={project} />
          <span className='flex items-center gap-1.5 text-muted-foreground'>
            <ProjectStatus id={project.id} />
          </span>
        </span>
        <span className='flex min-w-0 flex-col'>
          <span className='truncate font-medium'>{project.name}</span>
          <span className='text-muted-foreground'>
            {plural(project.chats, 'chat')}
          </span>
        </span>
      </Link>
    </li>
  );
}

export function Projects() {
  const projects = useProjects();
  const navigate = useNavigate();

  const [editing, setEditing] = useState<ProjectEditing>();

  const create = (
    <Button
      onClick={() => setEditing({ kind: 'new' })}
      size='sm'
      variant='outline'
    >
      New project
    </Button>
  );

  const all = projects.data?.projects ?? [];

  const empty = projects.isSuccess && all.length === 0;

  const emptyState = emptyCopy('projects');

  return (
    <div className='@container min-h-0 flex-1 overflow-y-auto'>
      <Page>
        <PageHeader
          actions={empty ? undefined : create}
          description='Each flask fills as Lab learns about the project.'
          title='Projects'
        />
        {projects.isPending && (
          <div aria-busy='true' className={grid}>
            {[0, 1, 2].map((tile) => (
              <Skeleton key={tile} className='h-32 rounded-xl' />
            ))}
          </div>
        )}
        {projects.isLoadingError && (
          <LoadError onRetry={() => projects.refetch()} subject='projects' />
        )}
        {empty && <EmptyState action={create} {...emptyState} />}
        {all.length > 0 && (
          <ul className={grid}>
            {all.map((project) => (
              <ProjectTile key={project.id} project={project} />
            ))}
          </ul>
        )}
      </Page>
      <ProjectDialog
        editing={editing}
        onClose={() => setEditing(undefined)}
        onCreated={({ id }) =>
          void navigate({
            params: { projectId: String(id) },
            to: '/projects/$projectId',
          })
        }
      />
    </div>
  );
}
