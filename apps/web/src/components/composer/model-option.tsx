import {
  currentLevel,
  hasLevels,
  levelLabels,
} from '@/components/composer/model-levels';
import { ProviderLogo } from '@/components/shared/provider-logo';
import {
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
} from '@/components/ui/dropdown-menu';
import type { Model, ModelChoice } from '@/lib/data/models';
import { cn } from '@/lib/utils';
import { Check, Star } from 'lucide-react';

function FavoriteButton({
  favorite,
  name,
  onToggle,
}: {
  favorite: boolean;
  name: string;
  onToggle: () => void;
}) {
  return (
    <button
      aria-label={`Favorite ${name}`}
      aria-pressed={favorite}
      className={cn(
        'flex size-5 shrink-0 items-center justify-center rounded text-muted-foreground transition-opacity hover:text-foreground',
        !favorite &&
          'hover-reveal group-hover/model:opacity-100 group-focus/model:opacity-100'
      )}
      onClick={(event) => {
        event.preventDefault();
        event.stopPropagation();
        onToggle();
      }}
      tabIndex={-1}
      type='button'
    >
      <Star
        aria-hidden='true'
        className={cn('size-3.5', favorite && 'fill-current')}
      />
    </button>
  );
}

export function ModelOption({
  current,
  favorite,
  model,
  onFavorite,
  onSelect,
  value,
}: {
  current: boolean;
  favorite: boolean;
  model: Model;
  onFavorite: () => void;
  onSelect: (choice: ModelChoice) => void;
  value: ModelChoice | undefined;
}) {
  const label = (
    <>
      <ProviderLogo id={model.provider} name={model.providerName} size='sm' />
      <span className='min-w-0 flex-1 truncate'>{model.name}</span>
      {current && <Check aria-hidden='true' className='size-4' />}
      <FavoriteButton
        favorite={favorite}
        name={model.name}
        onToggle={onFavorite}
      />
    </>
  );

  if (!hasLevels(model)) {
    return (
      <DropdownMenuItem
        className='group/model'
        onSelect={() =>
          onSelect({
            id: model.id,
            provider: model.provider,
            thinkingLevel: 'off',
          })
        }
      >
        {label}
      </DropdownMenuItem>
    );
  }

  const level = current ? currentLevel(model, value) : '';

  return (
    <DropdownMenuSub>
      <DropdownMenuSubTrigger className='group/model'>
        {label}
      </DropdownMenuSubTrigger>
      <DropdownMenuSubContent className='min-w-40'>
        <DropdownMenuLabel className='text-xs text-muted-foreground'>
          Thinking
        </DropdownMenuLabel>
        <DropdownMenuRadioGroup
          aria-label={`Thinking for ${model.name}`}
          onValueChange={(next) => {
            const thinkingLevel = model.thinkingLevels.find(
              (candidate) => candidate === next
            );

            if (thinkingLevel) {
              onSelect({
                id: model.id,
                provider: model.provider,
                thinkingLevel,
              });
            }
          }}
          value={level}
        >
          {model.thinkingLevels.map((option) => (
            <DropdownMenuRadioItem key={option} value={option}>
              {levelLabels[option]}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuSubContent>
    </DropdownMenuSub>
  );
}
