import { inPhoneApp } from '@/lib/native';

type Place = { pathname: string; search: { section?: string } };

function isChat(path: string) {
  return path.startsWith('/c/');
}

function chatting(path: string) {
  return path === '/' || isChat(path);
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

  if (paths.every(isChat)) {
    return false;
  }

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
