type Place = { pathname: string; search: { section?: string } };

type Change = {
  fromLocation?: Place;
  pathChanged: boolean;
  toLocation: Place;
};

const OVERLAYS = '[data-slot=dialog-content], [data-slot=sheet-content]';

function startsChat(paths: string[]) {
  return paths.includes('/') && paths.some((path) => path.startsWith('/c/'));
}

export function transitionTypes(
  { fromLocation, pathChanged, toLocation }: Change,
  covered: boolean
) {
  if (!fromLocation) {
    return false;
  }

  if (!pathChanged) {
    return (
      !covered &&
      fromLocation.search.section !== toLocation.search.section && ['page']
    );
  }

  const paths = [fromLocation.pathname, toLocation.pathname];

  if (paths.includes('/settings') || paths.includes('/welcome')) {
    return [covered ? 'cover' : 'screen'];
  }

  if (covered) {
    return false;
  }

  return [startsChat(paths) ? 'chat' : 'page'];
}

export function skipTransition(router: { shouldViewTransition?: unknown }) {
  router.shouldViewTransition = false;
}

export function pageTransition() {
  return (
    CSS.supports('selector(:active-view-transition-type(page))') && {
      types: (change: Change) =>
        transitionTypes(change, document.querySelector(OVERLAYS) !== null),
    }
  );
}
