import { inPhoneApp } from '@/lib/native';

type Place = { pathname: string };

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
  if (!fromLocation || !pathChanged) {
    return false;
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
