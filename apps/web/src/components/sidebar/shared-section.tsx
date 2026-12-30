import { NewSharedChat } from '@/components/chats/chat-people';
import { CompactLoadError } from '@/components/shared/load-error';
import { useSharedChats, useWorkspacePeople } from '@/lib/data/sharing';
import { Plus } from 'lucide-react';
import { useState } from 'react';

import { ChatRows } from './chat-rows';
import { HeaderButton, SidebarSection } from './sidebar-section';

export function SharedSection({
  onSelect,
  selected,
}: {
  onSelect?: () => void;
  selected: number | undefined;
}) {
  const shared = useSharedChats();
  const people = useWorkspacePeople();

  const [starting, setStarting] = useState(false);

  const chats = shared.data?.chats ?? [];
  const inviting = (people.data?.people ?? []).length > 0;

  if (shared.isLoadingError) {
    return (
      <CompactLoadError
        className='pl-2'
        onRetry={() => shared.refetch()}
        subject='shared chats'
      />
    );
  }

  if (chats.length === 0 && !inviting) {
    return null;
  }

  return (
    <>
      <SidebarSection
        actions={
          inviting && (
            <HeaderButton
              className='ml-auto'
              label='New shared chat'
              onClick={() => setStarting(true)}
            >
              <Plus aria-hidden='true' className='size-3.5' />
            </HeaderButton>
          )
        }
        collapsible={chats.length > 0}
        label='Shared chats'
        storageKey='shared-collapsed'
        subject='shared chats'
        title='Shared'
      >
        <ul className='flex flex-col gap-0.5'>
          <ChatRows chats={chats} onSelect={onSelect} selected={selected} />
        </ul>
      </SidebarSection>
      <NewSharedChat
        onClose={() => setStarting(false)}
        onContinue={onSelect}
        open={starting}
      />
    </>
  );
}
