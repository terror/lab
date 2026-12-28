import {
  type Model,
  type ModelChoice,
  type ModelKey,
  modelsQueryOptions,
  sameModel,
  useFavoriteModels,
  useRecentModels,
} from '@/lib/data/models';
import { useQuery } from '@tanstack/react-query';
import { type ReactElement, useState } from 'react';

const RECENT_LIMIT = 5;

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

export function useModelMenu(
  value: ModelChoice | undefined,
  onChange: (model: ModelChoice) => void
) {
  const models = useQuery(modelsQueryOptions);
  const [search, setSearch] = useState('');
  const [recent, setRecent] = useRecentModels();
  const [favorites, setFavorites] = useFavoriteModels();

  const options = models.data?.models ?? [];

  const current = options.find((model) => sameModel(model, value));

  const searching = search.trim().length > 0;

  const resolve = (keys: ModelKey[]) =>
    keys.flatMap((key) => options.filter((model) => sameModel(model, key)));

  const favoriteModels = resolve(favorites);

  const recentModels = resolve(
    recent.filter((key) => !favorites.some((other) => sameModel(key, other)))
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
      [choice, ...recent.filter((key) => !sameModel(key, choice))]
        .map(({ id, provider }) => ({ id, provider }))
        .slice(0, RECENT_LIMIT)
    );
  };

  const toggleFavorite = (model: Model) => {
    const key = { id: model.id, provider: model.provider };

    const others = favorites.filter((other) => !sameModel(other, key));

    setFavorites(
      others.length < favorites.length ? others : [...favorites, key]
    );
  };

  return {
    current,
    empty,
    favorite: (model: Model) => favorites.some((key) => sameModel(key, model)),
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
