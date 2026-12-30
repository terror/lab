import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { useConversationSummary } from '@/lib/data/conversations';
import type { Project } from '@/lib/data/projects';
import { useMoveToTrash } from '@/lib/data/trash';
import { cn } from '@/lib/utils';
import { useParams } from '@tanstack/react-router';
import { Ellipsis, Pencil, Trash2 } from 'lucide-react';

export function ProjectMenu({
  className,
  onRename,
  project,
}: {
  className?: string;
  onRename: () => void;
  project: Project;
}) {
  const chat = useConversationSummary(useParams({ strict: false }).id);

  const remove = useMoveToTrash(
    { id: project.id, kind: 'project' },
    (path) =>
      path === `/projects/${project.id}` ||
      (chat.data?.projectId === project.id && path === `/c/${chat.data.id}`)
  );

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          aria-label={`Options for ${project.name}`}
          className={cn(
            'flex items-center justify-center rounded-md text-muted-foreground transition-colors hover:text-foreground',
            className
          )}
          type='button'
        >
          <Ellipsis aria-hidden='true' className='size-4' />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align='start'>
        <DropdownMenuItem onSelect={onRename}>
          <Pencil aria-hidden='true' />
          Rename
        </DropdownMenuItem>
        <DropdownMenuItem
          onSelect={() => remove.mutate()}
          variant='destructive'
        >
          <Trash2 aria-hidden='true' />
          Delete
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
