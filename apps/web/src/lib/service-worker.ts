import { host } from '@/lib/host';
import { z } from 'zod';

const messageSchema = z.union([
  z.object({ chat: z.number() }),
  z.object({ fresh: z.literal(true) }),
]);

export async function installServiceWorker(
  openChat: (id: number) => void,
  refresh: () => void
) {
  if (!('serviceWorker' in navigator) || !host.can('worker.install')) {
    return;
  }

  navigator.serviceWorker.addEventListener('message', ({ data }) => {
    const message = messageSchema.parse(data);

    if ('chat' in message) {
      openChat(message.chat);
    } else {
      refresh();
    }
  });

  await navigator.serviceWorker.register('/sw.js');
}
