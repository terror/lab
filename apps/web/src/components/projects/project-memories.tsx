import { MemoryList } from '@/components/settings/memory-list';
import { LoadError } from '@/components/shared/load-error';
import { ListSkeleton } from '@/components/ui/list-row';
import { useProjectMemories } from '@/lib/data/memory';

export function ProjectMemories({ projectId }: { projectId: number }) {
  const memories = useProjectMemories(projectId);

  if (memories.isPending) {
    return <ListSkeleton />;
  }

  if (memories.isLoadingError) {
    return <LoadError onRetry={() => memories.refetch()} subject='memories' />;
  }

  return (
    <div className='px-3'>
      <MemoryList inProject memories={memories.data ?? []} />
    </div>
  );
}
