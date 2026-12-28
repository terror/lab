import { ModelLabel } from '@/components/composer/model-label';
import type { Picker } from '@/components/composer/model-menu';
import { DropdownMenuRadioItem } from '@/components/ui/dropdown-menu';
import type { Model } from '@/lib/data/models';
import { focusOnMount } from '@/lib/focus';
import { cn } from '@/lib/utils';
import { Star } from 'lucide-react';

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

export function modelKey({ id, provider }: Model) {
  return `${provider}:${id}`;
}

export function ModelOption({
  menu,
  model,
}: {
  menu: Picker['menu'];
  model: Model;
}) {
  return (
    <DropdownMenuRadioItem
      className='group/model'
      ref={!menu.long && model === menu.current ? focusOnMount : undefined}
      textValue={model.name}
      value={modelKey(model)}
    >
      <ModelLabel menu={menu} model={model} />
      {menu.long && (
        <FavoriteButton
          favorite={menu.favorite(model)}
          name={model.name}
          onToggle={() => menu.toggleFavorite(model)}
        />
      )}
    </DropdownMenuRadioItem>
  );
}
