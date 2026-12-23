import type { ShouldStartLoadRequest } from 'react-native-webview/lib/WebViewTypes';

export const pages = [
  { href: '/scheduled', label: 'Scheduled' },
  { href: '/library', label: 'Library' },
];

export function onLab(url: string, origin: string) {
  return URL.canParse(url) && new URL(url).origin === origin;
}

export function leavesLab(
  {
    isTopFrame,
    navigationType,
    url,
  }: Pick<ShouldStartLoadRequest, 'isTopFrame' | 'navigationType' | 'url'>,
  from: string,
  origin: string
) {
  return (
    isTopFrame &&
    navigationType === 'click' &&
    onLab(from, origin) &&
    !onLab(url, origin)
  );
}

export function screenPath(path: string) {
  return path.replace(/^\/(?=\?|$)/, '/new');
}

export function signedInScript(token: string, origin: string) {
  return `if (location.origin === ${JSON.stringify(origin)}) {
  dispatchEvent(new CustomEvent('lab:signed-in', { detail: ${JSON.stringify(token)} }));
}
true;`;
}
