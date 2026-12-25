import { inPhoneApp } from '@/lib/native';

type Place = { pathname: string; search: { section?: string } };

function chatting(path: string) {
  return path === '/' || path.startsWith('/c/');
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

  return [paths.every(chatting) ? 'chat' : 'page'];
}

export function pageTransition() {
  return (
    !inPhoneApp() &&
    CSS.supports('selector(:active-view-transition-type(page))') && {
      types: transitionTypes,
    }
  );
}
