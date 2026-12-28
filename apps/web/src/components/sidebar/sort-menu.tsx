import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { usePreference } from '@/lib/data/preferences';
import { chatSorts } from '@lab/client/chats';
import { ArrowDownUp } from 'lucide-react';

import { HeaderButton } from './sidebar-section';

export function SortMenu() {
  const [sort, setSort] = usePreference('chatSort');

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <HeaderButton className='ml-auto' label='Sort chats'>
          <ArrowDownUp aria-hidden='true' className='size-3.5' />
        </HeaderButton>
      </DropdownMenuTrigger>
      <DropdownMenuContent align='end' className='min-w-44'>
        <DropdownMenuLabel>Sort by</DropdownMenuLabel>
        <DropdownMenuRadioGroup
          onValueChange={(value) => {
            const choice = chatSorts.find(
              (candidate) => candidate.value === value
            );

            if (choice) {
              setSort(choice.value);
            }
          }}
          value={sort}
        >
          {chatSorts.map(({ label, value }) => (
            <DropdownMenuRadioItem key={value} value={value}>
              {label}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
