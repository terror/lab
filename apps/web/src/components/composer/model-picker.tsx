import {
  currentLevel,
  hasLevels,
  keepTyping,
  levelLabels,
  ModelOption,
  Notes,
  type Picker,
  SearchField,
  Section,
  useModelMenu,
} from '@/components/composer/model-options';
import { ModelSheet } from '@/components/composer/model-sheet';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { type Model, type ModelChoice } from '@/lib/data/models';
import { usePhone } from '@/lib/media';
import { ChevronDown } from 'lucide-react';
import { type ReactElement } from 'react';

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
  disabled,
  onChange,
  side = 'top',
  trigger,
  value,
}: {
  disabled?: boolean;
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
            disabled={disabled || menu.options.length === 0}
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
