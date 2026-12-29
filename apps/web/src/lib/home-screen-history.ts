import { createMemoryHistory } from '@tanstack/react-router';

import { inHomeScreenApp } from './native';

export function homeScreenHistory() {
  if (!inHomeScreenApp()) {
    return undefined;
  }

  const { hash, pathname, search } = window.location;

  const history = createMemoryHistory({
    initialEntries: [`${pathname}${search}${hash}`],
  });

  history.subscribe(({ location }) =>
    window.history.replaceState(null, '', location.href)
  );

  return history;
}
