import { NewSharedChat } from '@/components/chat/chat-people';
import { CompactLoadError } from '@/components/shared/load-error';
import { ConversationItem } from '@/components/sidebar/conversation-item';
import { useSharedChats, useWorkspacePeople } from '@/lib/data/sharing';
import { Plus } from 'lucide-react';
import { AnimatePresence } from 'motion/react';
import { useState } from 'react';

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
          <AnimatePresence initial={false}>
            {chats.map((chat) => (
              <ConversationItem
                key={chat.id}
                conversation={{ ...chat, pinned: false, projectId: null }}
                onSelect={onSelect}
                selected={chat.id === selected}
              />
            ))}
          </AnimatePresence>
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
