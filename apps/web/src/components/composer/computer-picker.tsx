import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { computerPlacesQueryOptions } from '@/lib/data/computer';
import { homePath } from '@/lib/format';
import type { ComputerPlace } from '@lab/protocol/details';
import { useQuery } from '@tanstack/react-query';
import { ChevronDown, Laptop, Monitor } from 'lucide-react';

const places = {
  cloud: { icon: Monitor, label: 'Lab’s computer' },
  mac: { icon: Laptop, label: 'Your Mac' },
};

function Place({
  description,
  disabled = false,
  value,
}: {
  description: string;
  disabled?: boolean;
  value: ComputerPlace;
}) {
  const { icon: Icon, label } = places[value];

  return (
    <DropdownMenuRadioItem disabled={disabled} value={value}>
      <Icon aria-hidden='true' className='mt-0.5 self-start' />
      <span className='flex min-w-0 flex-col'>
        {label}
        <span className='text-xs text-muted-foreground'>{description}</span>
      </span>
    </DropdownMenuRadioItem>
  );
}

export function ComputerPicker({
  disabled,
  onChange,
  value,
}: {
  disabled?: boolean;
  onChange: (place: ComputerPlace) => void;
  value: ComputerPlace;
}) {
  const { data, refetch } = useQuery(computerPlacesQueryOptions);

  if (!data?.cloud || (!data.mac && value === 'cloud')) {
    return null;
  }

  const { mac } = data;

  const { icon: Icon, label } = places[value];

  return (
    <DropdownMenu onOpenChange={(open) => open && void refetch()}>
      <DropdownMenuTrigger asChild>
        <Button
          className='min-w-0 shrink font-normal'
          disabled={disabled}
          type='button'
          variant='quiet'
        >
          <span className='sr-only'>Computer: </span>
          <Icon aria-hidden='true' />
          <span className='truncate text-foreground max-sm:sr-only'>
            {label}
          </span>
          <ChevronDown
            aria-hidden='true'
            className='max-sm:hidden'
            data-icon='inline-end'
          />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent className='w-72' side='top' sideOffset={8}>
        <DropdownMenuLabel>Where Lab works in this chat</DropdownMenuLabel>
        <DropdownMenuRadioGroup
          aria-label='Computer'
          onValueChange={(place) => onChange(place === 'mac' ? 'mac' : 'cloud')}
          value={value}
        >
          <Place
            description='Always on, but without your files.'
            value='cloud'
          />
          {mac && (
            <Place
              description={
                mac.connected
                  ? `Your files and tools in ${homePath(mac.folder)}.`
                  : `Open the Lab app on ${mac.name}.`
              }
              disabled={!mac.connected}
              value='mac'
            />
          )}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
