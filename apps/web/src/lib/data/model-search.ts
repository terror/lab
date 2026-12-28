import type { Model } from './models';

type Named = Pick<Model, 'id' | 'name' | 'providerName'>;

function squash(value: string) {
  return value.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
}

function rank({ name }: Named, wanted: string, favorite: boolean) {
  const squashed = squash(name);

  if (squashed === wanted) {
    return 0;
  }

  if (squashed.endsWith('batch')) {
    return 4;
  }

  if (favorite) {
    return 1;
  }

  return squashed.startsWith(wanted) ? 2 : 3;
}

export function searchModels<T extends Named>(
  models: readonly T[],
  search: string,
  favorite: (model: T) => boolean = () => false
) {
  const terms = search.split(/\s+/).map(squash).filter(Boolean);

  const wanted = terms.join('');

  return models
    .filter(({ id, name, providerName }) => {
      const text = [name, id, providerName].map(squash).join(' ');

      return terms.every((term) => text.includes(term));
    })
    .map((model) => ({ model, order: rank(model, wanted, favorite(model)) }))
    .toSorted((a, b) => a.order - b.order)
    .map(({ model }) => model);
}
