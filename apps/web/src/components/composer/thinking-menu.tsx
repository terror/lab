import { levelLabels } from '@/components/composer/model-levels';
import type { Picker } from '@/components/composer/model-menu';
import {
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
} from '@/components/ui/dropdown-menu';
import type { Model } from '@/lib/data/models';

export function ThinkingMenu({
  menu,
  model,
}: {
  menu: Picker['menu'];
  model: Model;
}) {
  const level = menu.levelOf(model);

  return (
    <>
      <DropdownMenuSeparator />
      <DropdownMenuSub>
        <DropdownMenuSubTrigger>
          <span className='flex-1'>Thinking</span>
          <span className='text-muted-foreground'>{levelLabels[level]}</span>
        </DropdownMenuSubTrigger>
        <DropdownMenuSubContent className='min-w-40'>
          <DropdownMenuRadioGroup
            aria-label={`Thinking for ${model.name}`}
            value={level}
          >
            {model.thinkingLevels.map((option) => (
              <DropdownMenuRadioItem
                key={option}
                onSelect={() => menu.pick(model, option)}
                value={option}
              >
                {levelLabels[option]}
              </DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>
        </DropdownMenuSubContent>
      </DropdownMenuSub>
    </>
  );
}
