import { currentLevel } from '@/components/composer/model-levels';
import { searchModels } from '@/lib/data/model-search';
import {
  type Model,
  type ModelChoice,
  type ModelKey,
  type ThinkingLevel,
  modelsQueryOptions,
  sameModel,
  useFavoriteModels,
  useRecentModels,
} from '@/lib/data/models';
import { useQuery } from '@tanstack/react-query';
import { type ReactElement, useState } from 'react';

const SHORT_LIST = 12;

const RECENT_KEPT = 12;

const RECENT_SHOWN = 5;

type Section = { models: Model[]; title?: string };

export function useModelMenu(
  value: ModelChoice | undefined,
  onChange: (model: ModelChoice) => void
) {
  const models = useQuery(modelsQueryOptions);
  const [search, setSearch] = useState('');
  const [recent, setRecent] = useRecentModels();
  const [favorites, setFavorites] = useFavoriteModels();

  const options = models.data?.models ?? [];
  const preset = models.data?.default ?? undefined;

  const current = options.find((model) => sameModel(model, value));

  const long = options.length > SHORT_LIST;

  const searching = search.trim().length > 0;

  const favorite = (model: Model) =>
    favorites.some((key) => sameModel(key, model));

  const resolve = (keys: ModelKey[]) =>
    keys.flatMap((key) => options.filter((model) => sameModel(model, key)));

  const first = options.filter((model) => sameModel(model, preset));

  const starred = resolve(favorites).filter((model) => !first.includes(model));

  const used = resolve(recent)
    .filter((model) => !first.includes(model) && !starred.includes(model))
    .slice(0, RECENT_SHOWN);

  const listed = [...first, ...starred, ...used];

  const sections = (): Section[] => {
    if (searching) {
      return [{ models: searchModels(options, search, favorite) }];
    }

    if (!long) {
      return [{ models: options }];
    }

    return [
      { models: first },
      { models: starred, title: 'Favorites' },
      { models: used, title: 'Recent' },
      {
        models: current && !listed.includes(current) ? [current] : [],
        title: 'Current',
      },
    ];
  };

  const levelOf = (model: Model) => {
    const known = [value, ...recent, preset].find(
      (choice) =>
        choice?.thinkingLevel !== undefined && sameModel(model, choice)
    );

    return currentLevel(model, known);
  };

  const select = (choice: ModelChoice) => {
    onChange(choice);

    const before = value?.thinkingLevel === undefined ? [] : [value];

    const others = [...before, ...recent].filter(
      (key, index, all) =>
        !sameModel(key, choice) &&
        all.findIndex((other) => sameModel(key, other)) === index
    );

    setRecent([choice, ...others].slice(0, RECENT_KEPT));
  };

  const pick = ({ id, provider }: Model, thinkingLevel: ThinkingLevel) =>
    select({ id, provider, thinkingLevel });

  const toggleFavorite = (model: Model) => {
    const key = { id: model.id, provider: model.provider };

    const others = favorites.filter((other) => !sameModel(other, key));

    setFavorites(
      others.length < favorites.length ? others : [...favorites, key]
    );
  };

  const note = (model: Model) => {
    if (sameModel(model, preset)) {
      return 'Default';
    }

    const twin = options.some(
      (other) => other !== model && other.name === model.name
    );

    return long || twin ? model.providerName : undefined;
  };

  return {
    current,
    favorite,
    fresh: long && !searching && starred.length === 0 && used.length === 0,
    levelOf,
    long,
    note,
    options,
    pick,
    search,
    searching,
    sections: sections().filter((section) => section.models.length > 0),
    setSearch,
    toggleFavorite,
  };
}

export type Picker = {
  again?: () => void;
  menu: ReturnType<typeof useModelMenu>;
  onCloseAutoFocus?: (event: Event) => void;
  onOpenChange: (open: boolean) => void;
  open: boolean;
  thinking: boolean;
  trigger: ReactElement | null;
};

export function againLabel({ current }: Picker['menu']) {
  return current ? `Try again with ${current.name}` : 'Try again';
}
