import {
  currentLevel,
  hasLevels,
  levelLabels,
} from '@/components/composer/model-levels';
import { type Picker, useModelMenu } from '@/components/composer/model-menu';
import { ModelOption } from '@/components/composer/model-option';
import {
  keepTyping,
  Notes,
  SearchField,
} from '@/components/composer/model-search';
import { ModelSheet } from '@/components/composer/model-sheet';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { type Model, type ModelChoice } from '@/lib/data/models';
import { usePhone } from '@/lib/media';
import { ChevronDown } from 'lucide-react';
import type { ReactElement, ReactNode } from 'react';

function triggerLabel(
  model: Model | undefined,
  choice: ModelChoice | undefined
) {
  if (!model) {
    return choice?.id ?? 'Model';
  }

  const level = currentLevel(model, choice);

  if (!hasLevels(model) || level === 'off') {
    return model.name;
  }

  return `${model.name} (${levelLabels[level]})`;
}

function Section({ children, title }: { children: ReactNode; title: string }) {
  return (
    <DropdownMenuGroup>
      <DropdownMenuLabel className='text-xs text-muted-foreground'>
        {title}
      </DropdownMenuLabel>
      {children}
    </DropdownMenuGroup>
  );
}

function ModelMenu({
  menu,
  side,
  trigger,
  value,
}: Picker & { side: 'bottom' | 'top' }) {
  const option = (model: Model) => (
    <ModelOption
      key={`${model.provider}:${model.id}`}
      current={model === menu.current}
      favorite={menu.favorite(model)}
      model={model}
      onFavorite={() => menu.toggleFavorite(model)}
      onSelect={menu.select}
      value={value}
    />
  );

  return (
    <DropdownMenu onOpenChange={() => menu.setSearch('')}>
      <DropdownMenuTrigger asChild>{trigger}</DropdownMenuTrigger>
      <DropdownMenuContent
        align='end'
        className='w-72 p-0'
        onKeyDownCapture={(event) => keepTyping(event, menu.searching)}
        side={side}
        sideOffset={8}
      >
        <SearchField className='sticky top-0 z-10' focus menu={menu} />
        <div className='p-1'>
          {menu.sections.map(({ models, title }) => (
            <Section key={title} title={title}>
              {models.map(option)}
            </Section>
          ))}
          <Notes menu={menu} />
        </div>
      </DropdownMenuContent>
    </DropdownMenu>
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
      trigger={
        trigger ?? (
          <Button
            aria-label={menu.current ? `Model: ${menu.current.name}` : 'Model'}
            className='min-w-0 shrink font-normal'
            disabled={menu.options.length === 0}
            type='button'
            variant='quiet'
          >
            <span className='truncate'>
              {triggerLabel(menu.current, value)}
            </span>
            <ChevronDown aria-hidden='true' data-icon='inline-end' />
          </Button>
        )
      }
      value={value}
    />
  );
}
