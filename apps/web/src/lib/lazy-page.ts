import { lazyRouteComponent } from '@tanstack/react-router';
import { useEffect } from 'react';

import { reloadWindow } from './reload';

const RELOADED = 'tanstack_router_reload:';

function allowReload() {
  for (const key of Object.keys(window.sessionStorage)) {
    if (key.startsWith(RELOADED)) {
      window.sessionStorage.removeItem(key);
    }
  }
}

function reloadOnce(error: unknown) {
  const key = `${RELOADED}${error instanceof Error ? error.message : String(error)}`;

  if (window.sessionStorage.getItem(key)) {
    throw error;
  }

  return function Reload() {
    useEffect(() => {
      window.sessionStorage.setItem(key, '1');
      reloadWindow();
    }, []);

    return null;
  };
}

export const lazyPage: typeof lazyRouteComponent = (load, name) =>
  lazyRouteComponent(async () => {
    try {
      const page = await load();

      allowReload();

      return page;
    } catch (error) {
      return { [name ?? 'default']: reloadOnce(error) } as Awaited<
        ReturnType<typeof load>
      >;
    }
  }, name);
