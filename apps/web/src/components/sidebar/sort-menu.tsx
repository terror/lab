import { ChoiceMenu } from '@/components/ui/choice-menu';
import { chatSorts } from '@/lib/data/chats';
import { usePreference } from '@/lib/data/preferences';
import { ArrowDownUp } from 'lucide-react';

import { HeaderButton } from './sidebar-section';

export function SortMenu() {
  const [sort, setSort] = usePreference('chatSort');

  return (
    <ChoiceMenu
      className='min-w-44'
      heading='Sort by'
      label='Sort chats'
      onChange={setSort}
      options={chatSorts}
      value={sort}
    >
      <HeaderButton className='ml-auto' label='Sort chats'>
        <ArrowDownUp aria-hidden='true' className='size-3.5' />
      </HeaderButton>
    </ChoiceMenu>
  );
}
