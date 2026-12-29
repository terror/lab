import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { choiceLabels } from '@/lib/data/connector-tools';
import { TOOL_CHOICES, type ToolChoice } from '@lab/protocol/connectors';
import { ChevronDown } from 'lucide-react';
import type { ComponentProps } from 'react';

export function ChoiceMenu({
  label,
  onChange,
  value,
  variant,
}: {
  label: string;
  onChange: (choice: ToolChoice) => void;
  value: ToolChoice | undefined;
  variant: ComponentProps<typeof Button>['variant'];
}) {
  const shown = value ? choiceLabels[value] : 'Mixed';

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button aria-label={`${label}: ${shown}`} size='sm' variant={variant}>
          {shown}
          <ChevronDown aria-hidden='true' className='text-muted-foreground' />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align='end'>
        <DropdownMenuRadioGroup aria-label={label} value={value ?? ''}>
          {TOOL_CHOICES.map((choice) => (
            <DropdownMenuRadioItem
              key={choice}
              onSelect={() => {
                if (choice !== value) {
                  onChange(choice);
                }
              }}
              value={choice}
            >
              {choiceLabels[choice]}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
