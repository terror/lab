import {
  type Editing,
  MemoryDialog,
} from '@/components/settings/memory-dialog';
import { MemoryList } from '@/components/settings/memory-list';
import { LoadError } from '@/components/shared/load-error';
import { EmptyState } from '@/components/ui/empty-state';
import { ListSkeleton } from '@/components/ui/list-row';
import { useProjectMemories } from '@/lib/data/memory';
import { emptyCopy } from '@/lib/feel/voice';
import { useState } from 'react';

export function ProjectMemories({ projectId }: { projectId: number }) {
  const memories = useProjectMemories(projectId);

  const [editing, setEditing] = useState<Editing>();

  if (memories.isPending) {
    return <ListSkeleton />;
  }

  if (memories.isLoadingError) {
    return <LoadError onRetry={() => memories.refetch()} subject='memories' />;
  }

  if (memories.data?.length === 0) {
    return <EmptyState {...emptyCopy('projectMemories')} />;
  }

  return (
    <div className='px-3'>
      <MemoryList memories={memories.data ?? []} onEdit={setEditing} />
      <MemoryDialog editing={editing} onClose={() => setEditing(undefined)} />
    </div>
  );
}
