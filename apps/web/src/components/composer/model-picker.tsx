import {
  changedLevel,
  hasLevels,
  levelLabels,
} from '@/components/composer/model-levels';
import {
  againLabel,
  type Picker,
  useModelMenu,
} from '@/components/composer/model-menu';
import { ModelOption, modelKey } from '@/components/composer/model-option';
import {
  keepTyping,
  Notes,
  SearchField,
} from '@/components/composer/model-search';
import { ModelSheet } from '@/components/composer/model-sheet';
import { ThinkingMenu } from '@/components/composer/thinking-menu';
import { ProviderLogo } from '@/components/shared/provider-logo';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import type { ModelChoice, ThinkingLevel } from '@/lib/data/models';
import { usePhone } from '@/lib/media';
import { ChevronDown, RotateCcw } from 'lucide-react';
import { type ReactElement, useState } from 'react';

function levelText(level: ThinkingLevel) {
  return level === 'off' ? 'Not thinking' : levelLabels[level];
}

function ModelMenu({
  again,
  menu,
  onCloseAutoFocus,
  onOpenChange,
  open,
  side,
  thinking,
  trigger,
}: Picker & { side: 'bottom' | 'top' }) {
  const { current } = menu;

  return (
    <DropdownMenu
      onOpenChange={(next) => {
        onOpenChange(next);
        menu.setSearch('');
      }}
      open={open}
    >
      <DropdownMenuTrigger asChild>{trigger}</DropdownMenuTrigger>
      <DropdownMenuContent
        align={thinking ? 'end' : 'start'}
        className='w-88 p-0'
        onCloseAutoFocus={onCloseAutoFocus}
        onKeyDownCapture={(event) =>
          menu.long && keepTyping(event, menu.searching)
        }
        side={side}
        sideOffset={8}
      >
        {menu.long && (
          <SearchField className='sticky top-0 z-10' focus menu={menu} />
        )}
        <div className='p-1'>
          {again && !menu.searching && (
            <>
              <DropdownMenuItem onSelect={again}>
                <RotateCcw aria-hidden='true' />
                {againLabel(menu)}
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuLabel>Or another model</DropdownMenuLabel>
            </>
          )}
          <DropdownMenuRadioGroup
            aria-label='Model'
            onValueChange={(key) => {
              const model = menu.options.find(
                (option) => modelKey(option) === key
              );

              if (model) {
                menu.pick(model, menu.levelOf(model));
              }
            }}
            value={current && modelKey(current)}
          >
            {menu.sections.map(({ models, title }) => (
              <DropdownMenuGroup key={title ?? ''}>
                {title && <DropdownMenuLabel>{title}</DropdownMenuLabel>}
                {models.map((model) => (
                  <ModelOption
                    key={modelKey(model)}
                    menu={menu}
                    model={model}
                  />
                ))}
              </DropdownMenuGroup>
            ))}
          </DropdownMenuRadioGroup>
          <Notes menu={menu} />
          {thinking && current && hasLevels(current) && !menu.searching && (
            <ThinkingMenu menu={menu} model={current} />
          )}
        </div>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function TriggerButton({
  menu,
  value,
  ...props
}: {
  menu: Picker['menu'];
  value: ModelChoice | undefined;
}) {
  const { current } = menu;

  const level = current && changedLevel(current, value);

  return (
    <Button
      {...props}
      className='min-w-0 shrink font-normal'
      disabled={menu.options.length === 0}
      type='button'
      variant='quiet'
    >
      {current && <span className='sr-only'>Model: </span>}
      {current && (
        <ProviderLogo id={current.maker} name={current.maker} size='sm' />
      )}
      <span className='truncate text-foreground'>
        {current?.name ?? value?.id ?? 'Model'}
      </span>
      {level && <span className='shrink-0'>{levelText(level)}</span>}
      <ChevronDown
        aria-hidden='true'
        className='max-sm:hidden'
        data-icon='inline-end'
      />
    </Button>
  );
}

export function ModelPicker({
  again,
  onChange,
  onCloseAutoFocus,
  onOpenChange,
  open,
  side = 'top',
  trigger,
  value,
}: {
  again?: () => void;
  onChange: (model: ModelChoice) => void;
  onCloseAutoFocus?: (event: Event) => void;
  onOpenChange?: (open: boolean) => void;
  open?: boolean;
  side?: 'bottom' | 'top';
  trigger?: ReactElement | null;
  value: ModelChoice | undefined;
}) {
  const menu = useModelMenu(value, onChange);
  const phone = usePhone();
  const [opened, setOpened] = useState(false);

  const Picker = phone ? ModelSheet : ModelMenu;

  return (
    <Picker
      again={again}
      menu={menu}
      onCloseAutoFocus={onCloseAutoFocus}
      onOpenChange={onOpenChange ?? setOpened}
      open={open ?? opened}
      side={side}
      thinking={trigger === undefined}
      trigger={
        trigger === undefined ? (
          <TriggerButton menu={menu} value={value} />
        ) : (
          trigger
        )
      }
    />
  );
}
