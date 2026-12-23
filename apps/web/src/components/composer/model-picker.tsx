import {
  levelNote,
  type Picker,
  useModelMenu,
} from '@/components/composer/model-options';
import { ModelPanel } from '@/components/composer/model-panel';
import { ModelSheet } from '@/components/composer/model-sheet';
import { ProviderLogo } from '@/components/shared/provider-logo';
import { Button } from '@/components/ui/button';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover';
import type { ModelChoice } from '@/lib/data/models';
import { usePhone } from '@/lib/media';
import { type ReactElement, useState } from 'react';

function ModelMenu({
  action,
  menu,
  side,
  trigger,
  value,
}: Picker & { action: string | undefined; side: 'bottom' | 'top' }) {
  const [open, setOpen] = useState(false);

  return (
    <Popover
      onOpenChange={(next) => {
        setOpen(next);
        menu.setSearch('');
      }}
      open={open}
    >
      <PopoverTrigger asChild>{trigger}</PopoverTrigger>
      <PopoverContent
        align='end'
        aria-label='Model'
        className='flex max-h-(--radix-popover-content-available-height) max-w-(--radix-popover-content-available-width) flex-col'
        collisionPadding={8}
        onOpenAutoFocus={(event) => {
          event.preventDefault();

          if (event.currentTarget instanceof HTMLElement) {
            event.currentTarget
              .querySelector<HTMLElement>('[data-autofocus]')
              ?.focus();
          }
        }}
        side={side}
        sideOffset={8}
      >
        <ModelPanel
          action={action}
          menu={menu}
          onClose={() => setOpen(false)}
          value={value}
        />
      </PopoverContent>
    </Popover>
  );
}

export function ModelPicker({
  action,
  disabled,
  onChange,
  side = 'top',
  trigger,
  value,
}: {
  action?: string;
  disabled?: boolean;
  onChange: (model: ModelChoice) => void;
  side?: 'bottom' | 'top';
  trigger?: ReactElement;
  value: ModelChoice | undefined;
}) {
  const menu = useModelMenu(value, onChange);
  const phone = usePhone();

  const { current } = menu;

  const label = current
    ? [current.name, levelNote(current, value)].filter(Boolean).join(' ')
    : undefined;

  const button = trigger ?? (
    <Button
      aria-label={label ? `Model: ${label}` : 'Model'}
      className='min-w-0 shrink font-normal'
      disabled={disabled || menu.options.length === 0}
      type='button'
      variant='quiet'
    >
      {current && (
        <ProviderLogo
          id={current.provider}
          name={current.providerName}
          size='sm'
        />
      )}
      <span className='truncate'>{label ?? value?.id ?? 'Model'}</span>
    </Button>
  );

  if (phone) {
    return <ModelSheet menu={menu} trigger={button} value={value} />;
  }

  return (
    <ModelMenu
      action={action}
      menu={menu}
      side={side}
      trigger={button}
      value={value}
    />
  );
}
