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
import { Search } from 'lucide-react';
import { type ReactElement, useState } from 'react';

const levels = thinkingLevelSchema.options;

const RECENT_LIMIT = 5;

export type LevelOption = ThinkingLevel | 'default';

export const levelLabels: Record<LevelOption, string> = {
  default: 'Default',
  high: 'High',
  low: 'Low',
  max: 'Max',
  medium: 'Medium',
  minimal: 'Minimal',
  off: 'Off',
  xhigh: 'Extra high',
};

export function levelOptions(model: Model): LevelOption[] {
  return [
    'default',
    ...levels.filter((level) => model.thinkingLevels.includes(level)),
  ];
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

export function currentLevel(
  model: Model,
  choice: ModelChoice | undefined
): LevelOption {
  return choice?.thinkingLevel ? clamp(model, choice.thinkingLevel) : 'default';
}

export function withLevel(
  { id, provider }: ModelKey,
  level: LevelOption
): ModelChoice {
  return level === 'default'
    ? { id, provider }
    : { id, provider, thinkingLevel: level };
}

export function switchModel(
  model: Model,
  current: Model | undefined,
  choice: ModelChoice | undefined
) {
  if (!hasLevels(model)) {
    return withLevel(model, 'off');
  }

  return withLevel(
    model,
    current && hasLevels(current) ? currentLevel(model, choice) : 'default'
  );
}

export function levelNote(model: Model, choice: ModelChoice | undefined) {
  const level = currentLevel(model, choice);

  return level === 'default' || level === 'off'
    ? undefined
    : levelLabels[level];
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

export function same(a: ModelKey, b: ModelKey) {
  return a.id === b.id && a.provider === b.provider;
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

  const find = (choice: ModelChoice | undefined) =>
    options.find((model) => choice && same(model, choice));

  const current = find(value);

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
    favoriteModels,
    favorite: (model: Model) => favorites.some((key) => same(key, model)),
    find,
    options,
    recentModels,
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
  menu,
}: {
  className?: string;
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
        placeholder={`Search ${menu.options.length} models`}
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
