import { lazyRouteComponent } from '@tanstack/react-router';

const RELOADED = 'tanstack_router_reload:';

function allowReload() {
  for (const key of Object.keys(window.sessionStorage)) {
    if (key.startsWith(RELOADED)) {
      window.sessionStorage.removeItem(key);
    }
  }
}

export const lazyPage: typeof lazyRouteComponent = (load, name) =>
  lazyRouteComponent(async () => {
    const page = await load();

    allowReload();

    return page;
  }, name);
