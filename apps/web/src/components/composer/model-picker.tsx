import {
  changedLevel,
  hasLevels,
  levelLabels,
} from '@/components/composer/model-levels';
import { type Picker, useModelMenu } from '@/components/composer/model-menu';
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
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import type { ModelChoice, ThinkingLevel } from '@/lib/data/models';
import { usePhone } from '@/lib/media';
import { ChevronDown } from 'lucide-react';
import type { ReactElement } from 'react';

function levelText(level: ThinkingLevel) {
  return level === 'off' ? 'Not thinking' : levelLabels[level];
}

function ModelMenu({
  menu,
  side,
  thinking,
  trigger,
}: Picker & { side: 'bottom' | 'top' }) {
  const { current } = menu;

  return (
    <DropdownMenu onOpenChange={() => menu.setSearch('')}>
      <DropdownMenuTrigger asChild>{trigger}</DropdownMenuTrigger>
      <DropdownMenuContent
        align='end'
        className='w-88 p-0'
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
  onChange,
  side = 'top',
  trigger,
  value,
}: {
  onChange: (model: ModelChoice) => void;
  side?: 'bottom' | 'top';
  trigger?: ReactElement;
  value: ModelChoice | undefined;
}) {
  const menu = useModelMenu(value, onChange);
  const phone = usePhone();

  const Picker = phone ? ModelSheet : ModelMenu;

  return (
    <Picker
      menu={menu}
      side={side}
      thinking={trigger === undefined}
      trigger={trigger ?? <TriggerButton menu={menu} value={value} />}
    />
  );
}
