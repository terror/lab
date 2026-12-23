import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  conversationsQueryKey,
  useConversationSummary,
} from '@/lib/data/conversations';
import {
  type Project,
  deleteProject,
  projectsQueryOptions,
} from '@/lib/data/projects';
import { useUndoTrash } from '@/lib/data/trash';
import { undoToast } from '@/lib/data/undo';
import { useCurrentPath } from '@/lib/location';
import { cn } from '@/lib/utils';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useNavigate, useParams } from '@tanstack/react-router';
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
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const currentPath = useCurrentPath();
  const chat = useConversationSummary(useParams({ strict: false }).id);

  const page = `/projects/${project.id}`;

  const refresh = () =>
    Promise.all([
      queryClient.invalidateQueries({
        queryKey: projectsQueryOptions.queryKey,
      }),
      queryClient.invalidateQueries({ queryKey: conversationsQueryKey }),
    ]);

  const undo = useUndoTrash();

  const remove = useMutation({
    mutationFn: () => deleteProject(project.id),
    onSuccess: async () => {
      const path = currentPath();

      const viewing =
        path === page ||
        (chat.data?.projectId === project.id && path === `/c/${chat.data.id}`);

      undoToast('Project moved to Trash.', () =>
        undo({ id: project.id, kind: 'project' }, async () => {
          if (viewing) {
            await navigate({ href: path });
          }
        })
      );

      if (viewing) {
        await navigate({ to: '/' });
      }

      await refresh();
    },
  });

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
