import { MemoryBrowser } from '@/components/settings/memory-browser';
import {
  type Editing,
  MemoryDialog,
} from '@/components/settings/memory-dialog';
import { SettingRow } from '@/components/settings/setting-row';
import { ListStatus } from '@/components/shared/load-error';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import {
  memoryQueryOptions,
  updateMemory,
  useMemoryUpdate,
} from '@/lib/data/memory';
import { useQuery } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import { useState } from 'react';

import { SettingsHeader } from './settings-header';

export function Memory() {
  const memory = useQuery(memoryQueryOptions);

  const [added, setAdded] = useState(0);
  const [editing, setEditing] = useState<Editing>();

  const update = useMemoryUpdate((referenceChats: boolean) =>
    updateMemory({ referenceChats })
  );

  const add = (
    <Button onClick={() => setEditing({ kind: 'new' })} size='sm'>
      <Plus aria-hidden='true' />
      Add memory
    </Button>
  );

  return (
    <>
      <SettingsHeader
        actions={add}
        description='What Lab remembers across chats.'
        section='memory'
      />
      <ListStatus query={memory} subject='memory' />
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
          <MemoryBrowser key={added} onEdit={setEditing} state={memory.data} />
        </>
      )}
      <MemoryDialog
        editing={editing}
        onAdded={() => setAdded((count) => count + 1)}
        onClose={() => setEditing(undefined)}
      />
    </>
  );
}
