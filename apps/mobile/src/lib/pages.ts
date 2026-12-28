import { pageTitles } from '@lab/client/pages';
import type { ShouldStartLoadRequest } from 'react-native-webview/lib/WebViewTypes';

export const pages = Object.entries(pageTitles).map(([href, label]) => ({
  href,
  label,
}));

const mapsPaths = new Map([
  ['maps.apple.com', '/'],
  ['waze.com', '/ul'],
  ['www.google.com', '/maps/'],
  ['www.waze.com', '/ul'],
]);

function opensMaps({ hostname, pathname, protocol }: URL) {
  const path = mapsPaths.get(hostname);

  return (
    protocol === 'https:' && path !== undefined && pathname.startsWith(path)
  );
}

export function linkOpener(url: string) {
  if (!URL.canParse(url)) {
    return undefined;
  }

  const parsed = new URL(url);

  if (opensMaps(parsed)) {
    return 'system';
  }

  const { protocol } = parsed;

  if (protocol === 'http:' || protocol === 'https:') {
    return 'browser';
  }

  if (protocol === 'mailto:' || protocol === 'tel:') {
    return 'system';
  }

  return undefined;
}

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

export function sharePath(url: string, initial: boolean, now: number) {
  if (!URL.canParse(url) || new URL(url).hostname !== 'expo-sharing') {
    return url;
  }

  return initial ? '/' : `/new?shared=${now}`;
}

export function eventScript(
  type: 'lab:position' | 'lab:shared' | 'lab:signed-in',
  detail: string,
  origin: string
) {
  return `if (location.origin === ${JSON.stringify(origin)}) {
  dispatchEvent(new CustomEvent('${type}', { detail: ${JSON.stringify(detail)} }));
}
true;`;
}
