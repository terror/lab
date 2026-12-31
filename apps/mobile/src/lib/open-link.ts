import { openBrowserAsync } from 'expo-web-browser';
import { Linking } from 'react-native';

import { currentServer } from './server';

const opensElsewhere = /^(mailto|tel):/;

export async function openLink(href: string) {
  const server = currentServer();

  if (!URL.canParse(href, server)) {
    return;
  }

  const url = new URL(href, server);

  if (url.origin === server || opensElsewhere.test(url.protocol)) {
    await Linking.openURL(url.href);
  } else if (/^https?:$/.test(url.protocol)) {
    await openBrowserAsync(url.href);
  }
}
