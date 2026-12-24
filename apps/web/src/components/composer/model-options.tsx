import { ProviderLogo } from '@/components/shared/provider-logo';
import {
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
} from '@/components/ui/dropdown-menu';
import {
  type Model,
  type ModelChoice,
  type ThinkingLevel,
  modelsQueryOptions,
  type ModelKey,
  useFavoriteModels,
  useRecentModels,
} from '@/lib/data/models';
import { cn } from '@/lib/utils';
import { thinkingLevelSchema } from '@lab/server/schemas';
import { useQuery } from '@tanstack/react-query';
import { Check, Search, Star } from 'lucide-react';
import {
  type KeyboardEvent,
  type ReactElement,
  type ReactNode,
  useState,
} from 'react';

const levels = thinkingLevelSchema.options;

const RECENT_LIMIT = 5;

export const levelLabels: Record<ThinkingLevel, string> = {
  high: 'High',
  low: 'Low',
  max: 'Max',
  medium: 'Medium',
  minimal: 'Minimal',
  off: 'Off',
  xhigh: 'Extra high',
};

export function supportedLevels(model: Model) {
  return levels.filter((level) => model.thinkingLevels.includes(level));
}

export function hasLevels(model: Model) {
  return model.thinkingLevels.length > 1;
}

function clamp(model: Model, level: ThinkingLevel) {
  const supported = (candidate: ThinkingLevel) =>
    model.thinkingLevels.includes(candidate);

  const index = levels.indexOf(level);

  return (
    levels.slice(index).find(supported) ??
    levels.slice(0, index).findLast(supported) ??
    'off'
  );
}

export function currentLevel(model: Model, choice: ModelChoice | undefined) {
  return clamp(model, choice?.thinkingLevel ?? model.defaultLevel);
}

function groupByProvider(models: Model[]) {
  const groups = new Map<string, Model[]>();

  for (const model of models) {
    groups.set(model.providerName, [
      ...(groups.get(model.providerName) ?? []),
      model,
    ]);
  }

  return [...groups];
}

function matches(model: Model, search: string) {
  const haystack = [model.name, model.id, model.providerName]
    .join(' ')
    .toLowerCase();

  const terms = search.toLowerCase().split(/\s+/).filter(Boolean);

  return terms.every((term) => haystack.includes(term));
}

function onSearchKeyDown(event: KeyboardEvent<HTMLInputElement>) {
  if (event.key === 'ArrowDown') {
    event.preventDefault();

    event.currentTarget
      .closest('[role=menu]')
      ?.querySelector<HTMLElement>('[role^=menuitem]')
      ?.focus();

    return;
  }

  if (event.key !== 'Escape' && event.key !== 'Tab') {
    event.stopPropagation();
  }
}

function editsText(event: KeyboardEvent, searching: boolean) {
  if (event.altKey || event.ctrlKey || event.metaKey) {
    return false;
  }

  if (event.key === ' ') {
    return searching;
  }

  return event.key.length === 1 || event.key === 'Backspace';
}

export function keepTyping(
  event: KeyboardEvent<HTMLElement>,
  searching: boolean
) {
  const { currentTarget, target } = event;

  if (
    target instanceof HTMLInputElement ||
    !(target instanceof Node) ||
    !currentTarget.contains(target) ||
    !editsText(event, searching)
  ) {
    return;
  }

  event.stopPropagation();
  currentTarget.querySelector('input')?.focus();
}

function same(a: ModelKey, b: ModelKey) {
  return a.id === b.id && a.provider === b.provider;
}

function focusOnMount(element: HTMLInputElement | null) {
  element?.focus();
}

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
      aria-label={favorite ? `Unfavorite ${name}` : `Favorite ${name}`}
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
            const thinkingLevel = supportedLevels(model).find(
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
          {supportedLevels(model).map((option) => (
            <DropdownMenuRadioItem key={option} value={option}>
              {levelLabels[option]}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuSubContent>
    </DropdownMenuSub>
  );
}

export function Section({
  children,
  title,
}: {
  children: ReactNode;
  title: string;
}) {
  return (
    <DropdownMenuGroup>
      <DropdownMenuLabel className='text-xs text-muted-foreground'>
        {title}
      </DropdownMenuLabel>
      {children}
    </DropdownMenuGroup>
  );
}

export function useModelMenu(
  value: ModelChoice | undefined,
  onChange: (model: ModelChoice) => void
) {
  const models = useQuery(modelsQueryOptions);
  const [search, setSearch] = useState('');
  const [recent, setRecent] = useRecentModels();
  const [favorites, setFavorites] = useFavoriteModels();

  const options = models.data?.models ?? [];

  const current = options.find(
    ({ id, provider }) => id === value?.id && provider === value.provider
  );

  const searching = search.trim().length > 0;

  const resolve = (keys: ModelKey[]) =>
    keys.flatMap((key) => options.filter((model) => same(model, key)));

  const favoriteModels = resolve(favorites);

  const recentModels = resolve(
    recent.filter((key) => !favorites.some((other) => same(key, other)))
  );

  const empty =
    !searching && favoriteModels.length === 0 && recentModels.length === 0;

  const sections = searching
    ? groupByProvider(options.filter((model) => matches(model, search))).map(
        ([title, group]) => ({ models: group, title })
      )
    : [
        { models: favoriteModels, title: 'Favorites' },
        { models: recentModels, title: 'Recent' },
        { models: empty && current ? [current] : [], title: 'Current' },
      ].filter((section) => section.models.length > 0);

  const select = (choice: ModelChoice) => {
    onChange(choice);

    setRecent(
      [choice, ...recent.filter((key) => !same(key, choice))]
        .map(({ id, provider }) => ({ id, provider }))
        .slice(0, RECENT_LIMIT)
    );
  };

  const toggleFavorite = (model: Model) => {
    const key = { id: model.id, provider: model.provider };

    const others = favorites.filter((other) => !same(other, key));

    setFavorites(
      others.length < favorites.length ? others : [...favorites, key]
    );
  };

  return {
    current,
    empty,
    favorite: (model: Model) => favorites.some((key) => same(key, model)),
    options,
    search,
    searching,
    sections,
    select,
    setSearch,
    toggleFavorite,
  };
}

export type Picker = {
  menu: ReturnType<typeof useModelMenu>;
  trigger: ReactElement;
  value: ModelChoice | undefined;
};

export function SearchField({
  className,
  focus = false,
  menu,
}: {
  className?: string;
  focus?: boolean;
  menu: Picker['menu'];
}) {
  return (
    <div
      className={cn(
        'flex items-center gap-2 border-b bg-popover px-3',
        className
      )}
    >
      <Search
        aria-hidden='true'
        className='size-4 shrink-0 text-muted-foreground'
      />
      <input
        aria-label='Search models'
        className='h-10 w-full bg-transparent text-sm outline-none placeholder:text-muted-foreground'
        onChange={(event) => menu.setSearch(event.target.value)}
        onKeyDown={onSearchKeyDown}
        placeholder={`Search ${menu.options.length} models`}
        ref={focus ? focusOnMount : undefined}
        value={menu.search}
      />
    </div>
  );
}

export function Notes({ menu }: { menu: Picker['menu'] }) {
  if (menu.searching && menu.sections.length === 0) {
    return (
      <p className='px-2 py-6 text-center text-sm text-muted-foreground'>
        No models found
      </p>
    );
  }

  if (menu.empty) {
    return (
      <p className='px-2 py-3 text-xs text-muted-foreground'>
        Search to find any model, and star the ones you use most.
      </p>
    );
  }

  return null;
}
