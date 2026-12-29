type Place = { pathname: string; search: { section?: string } };

function startsChat(paths: string[]) {
  return paths.includes('/') && paths.some((path) => path.startsWith('/c/'));
}

export function transitionTypes({
  fromLocation,
  pathChanged,
  toLocation,
}: {
  fromLocation?: Place;
  pathChanged: boolean;
  toLocation: Place;
}) {
  if (!fromLocation) {
    return false;
  }

  if (!pathChanged) {
    return (
      fromLocation.search.section !== toLocation.search.section && ['page']
    );
  }

  const paths = [fromLocation.pathname, toLocation.pathname];

  if (paths.includes('/settings')) {
    return ['screen'];
  }

  return [startsChat(paths) ? 'chat' : 'page'];
}

export function skipTransition(router: { shouldViewTransition?: unknown }) {
  router.shouldViewTransition = false;
}

export function pageTransition() {
  return (
    CSS.supports('selector(:active-view-transition-type(page))') && {
      types: transitionTypes,
    }
  );
}
