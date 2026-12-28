import { z } from 'zod';

import { inDesktopApp } from './native';

const messageSchema = z.object({ chat: z.number() });

export async function installServiceWorker(openChat: (id: number) => void) {
  if (!('serviceWorker' in navigator) || inDesktopApp()) {
    return;
  }

  navigator.serviceWorker.addEventListener('message', ({ data }) => {
    openChat(messageSchema.parse(data).chat);
  });

  await navigator.serviceWorker.register('/sw.js');
}
