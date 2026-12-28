import { CompactLoadError } from '@/components/shared/load-error';
import { MorePages } from '@/components/shared/load-more';
import { ConversationItem } from '@/components/sidebar/conversation-item';
import { usePinnedConversations } from '@/lib/data/conversations';
import { loadedItems } from '@/lib/data/paged-list';
import { AnimatePresence } from 'motion/react';

import { SidebarSection } from './sidebar-section';
import { SortMenu } from './sort-menu';

export function PinnedSection({
  onSelect,
  selected,
}: {
  onSelect?: () => void;
  selected: number | undefined;
}) {
  const pinned = usePinnedConversations();

  if (pinned.status === 'failed') {
    return (
      <CompactLoadError
        className='pl-2'
        onRetry={pinned.retry}
        subject='pinned chats'
      />
    );
  }

  const chats = loadedItems(pinned);

  if (chats.length === 0) {
    return null;
  }

  return (
    <SidebarSection
      actions={<SortMenu />}
      label='Pinned chats'
      storageKey='pinned-collapsed'
      subject='pinned chats'
      title='Pinned'
    >
      <ul className='flex flex-col gap-0.5'>
        <AnimatePresence initial={false}>
          {chats.map((conversation) => (
            <ConversationItem
              key={conversation.id}
              conversation={conversation}
              onSelect={onSelect}
              selected={conversation.id === selected}
            />
          ))}
        </AnimatePresence>
      </ul>
      <MorePages className='pl-2' list={pinned} subject='more pinned chats' />
    </SidebarSection>
  );
}
