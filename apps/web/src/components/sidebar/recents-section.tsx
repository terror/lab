import { CompactLoadError } from '@/components/shared/load-error';
import { MorePages } from '@/components/shared/load-more';
import type { ListedChat } from '@/lib/data/conversations';
import { type PagedList, loadedItems } from '@/lib/data/paged-list';

import { ChatRows } from './chat-rows';
import { SidebarSection } from './sidebar-section';
import { SortMenu } from './sort-menu';

export function RecentsSection({
  onSelect,
  recents,
  selected,
}: {
  onSelect?: () => void;
  recents: PagedList<ListedChat>;
  selected: number | undefined;
}) {
  return (
    <SidebarSection
      actions={<SortMenu />}
      header={recents.status === 'failed' || loadedItems(recents).length > 0}
      label='Chats'
      storageKey='recents-collapsed'
      subject='chats'
      title='Recents'
    >
      {recents.status === 'failed' && (
        <CompactLoadError
          className='pl-2'
          onRetry={recents.retry}
          subject='chats'
        />
      )}
      <ul className='flex flex-col gap-0.5'>
        {recents.status === 'ready' && (
          <ChatRows
            chats={recents.items}
            onSelect={onSelect}
            selected={selected}
          />
        )}
      </ul>
      <MorePages className='pl-2' list={recents} subject='more chats' />
    </SidebarSection>
  );
}
