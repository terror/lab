import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { ChevronDown } from 'lucide-react';
import type { ComponentProps, ReactNode } from 'react';

function ChoiceMenu<T extends string>({
  align = 'end',
  children,
  heading,
  label,
  onChange,
  options,
  placeholder,
  value,
  variant = 'quiet',
  ...content
}: Pick<
  ComponentProps<typeof DropdownMenuContent>,
  'align' | 'className' | 'ref' | 'sideOffset'
> & {
  children?: ReactNode;
  heading?: string;
  label: string;
  onChange: (value: T) => void;
  options: readonly { label: ReactNode; value: T }[];
  placeholder?: string;
  value: T | undefined;
  variant?: ComponentProps<typeof Button>['variant'];
}) {
  const chosen = options.find((option) => option.value === value);

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        {children ?? (
          <Button size='sm' variant={variant}>
            <span className='sr-only'>{label}: </span>
            {chosen?.label ?? placeholder}
            <ChevronDown aria-hidden='true' className='text-muted-foreground' />
          </Button>
        )}
      </DropdownMenuTrigger>
      <DropdownMenuContent align={align} {...content}>
        {heading && <DropdownMenuLabel>{heading}</DropdownMenuLabel>}
        <DropdownMenuRadioGroup aria-label={label} value={value}>
          {options.map((option) => (
            <DropdownMenuRadioItem
              key={option.value}
              onSelect={() => {
                if (option.value !== value) {
                  onChange(option.value);
                }
              }}
              value={option.value}
            >
              {option.label}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export { ChoiceMenu };
