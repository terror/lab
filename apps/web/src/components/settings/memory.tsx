import { MemoryDialog, MemoryList } from '@/components/settings/memory-list';
import { MemoryMerges } from '@/components/settings/memory-merges';
import { SettingRow } from '@/components/settings/setting-row';
import { LoadError } from '@/components/shared/load-error';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { ListSkeleton } from '@/components/ui/list-row';
import { PageHeader } from '@/components/ui/page';
import { SectionHeading } from '@/components/ui/section-heading';
import { Switch } from '@/components/ui/switch';
import {
  memoryQueryOptions,
  updateMemory,
  useMemoryUpdate,
} from '@/lib/data/memory';
import { emptyCopy } from '@/lib/feel/voice';
import { useQuery } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import { useState } from 'react';

export function Memory() {
  const memory = useQuery(memoryQueryOptions);

  const [adding, setAdding] = useState(false);

  const emptyState = emptyCopy('memory');

  const update = useMemoryUpdate((referenceChats: boolean) =>
    updateMemory({ referenceChats })
  );

  const add = (
    <Button onClick={() => setAdding(true)} size='sm'>
      <Plus aria-hidden='true' />
      Add memory
    </Button>
  );

  return (
    <>
      <PageHeader
        actions={add}
        description='What Lab remembers across chats.'
        title='Memory'
      />
      {memory.isPending && <ListSkeleton />}
      {memory.isLoadingError && (
        <LoadError onRetry={() => memory.refetch()} subject='memory' />
      )}
      {memory.data && (
        <>
          <ul className='flex flex-col gap-0.5'>
            <SettingRow
              control={
                <Switch
                  checked={memory.data.referenceChats}
                  disabled={update.isPending}
                  id='reference-chats'
                  onCheckedChange={(checked) => update.mutate(checked)}
                />
              }
              description='Let Lab search and read your earlier chats when they would help.'
              htmlFor='reference-chats'
              label='Reference other chats'
            />
          </ul>
          <section className='flex flex-col gap-2'>
            <SectionHeading>Memories</SectionHeading>
            {memory.data.memories.length === 0 && (
              <EmptyState {...emptyState} />
            )}
            <MemoryMerges merges={memory.data.merges} />
            <MemoryList memories={memory.data.memories} />
          </section>
        </>
      )}
      <MemoryDialog
        editing={adding ? { kind: 'new' } : undefined}
        onClose={() => setAdding(false)}
      />
    </>
  );
}
