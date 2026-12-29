import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { InputGroup, InputGroupInput } from '@/components/ui/input-group';
import { clockTime } from '@lab/protocol/schedules';
import { ChevronDown } from 'lucide-react';

const STEP = 30;

const options = Array.from({ length: (24 * 60) / STEP }, (_, index) => {
  const hour = Math.floor((index * STEP) / 60);
  const minute = (index * STEP) % 60;

  return {
    label: clockTime(hour, minute),
    value: [hour, minute]
      .map((part) => String(part).padStart(2, '0'))
      .join(':'),
  };
});

function showNearest(content: HTMLElement | null, time: string) {
  const nearest = options.findLastIndex(({ value }) => value <= time);

  const items = content?.querySelectorAll('[role=menuitemradio]');

  items?.[nearest]?.scrollIntoView({ block: 'center' });
}

export function TimeInput({
  id,
  onChange,
  value,
}: {
  id: string;
  onChange: (time: string) => void;
  value: string;
}) {
  return (
    <InputGroup>
      <InputGroupInput
        className='dark:scheme-dark [&::-webkit-calendar-picker-indicator]:hidden'
        id={id}
        onChange={(event) => onChange(event.target.value)}
        type='time'
        value={value}
      />
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            aria-label='Common times'
            className='mr-0.5 pointer-coarse:hidden'
            size='icon-sm'
            type='button'
            variant='quiet'
          >
            <ChevronDown aria-hidden='true' />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent
          ref={(content) => showNearest(content, value)}
          align='end'
          className='max-h-64'
        >
          <DropdownMenuRadioGroup
            aria-label='Common times'
            onValueChange={onChange}
            value={value}
          >
            {options.map((option) => (
              <DropdownMenuRadioItem
                key={option.value}
                className='tabular-nums'
                value={option.value}
              >
                {option.label}
              </DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>
        </DropdownMenuContent>
      </DropdownMenu>
    </InputGroup>
  );
}
