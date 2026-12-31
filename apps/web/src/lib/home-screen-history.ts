import { inHomeScreenApp } from '@/lib/home-screen';
import { createMemoryHistory } from '@tanstack/react-router';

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
