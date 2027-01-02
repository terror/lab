import { call, client } from './data/client';
import { host } from './host';

const KEY_CHANGED = 'InvalidStateError';

export function usesPush() {
  return (
    navigator.maxTouchPoints > 0 &&
    'PushManager' in window &&
    !host.can('notifications.show')
  );
}

async function subscribe(pushManager: PushManager, key: string) {
  const options = { applicationServerKey: key, userVisibleOnly: true };

  try {
    return await pushManager.subscribe(options);
  } catch (error) {
    const made = await pushManager.getSubscription();

    if (!made || !(error instanceof Error && error.name === KEY_CHANGED)) {
      throw error;
    }

    await made.unsubscribe();

    return pushManager.subscribe(options);
  }
}

export async function startPush() {
  const { key } = await call(client.push.$get());

  const { pushManager } = await navigator.serviceWorker.ready;

  const subscription = await subscribe(pushManager, key);

  const { keys: { auth = '', p256dh = '' } = {} } = subscription.toJSON();

  await call(
    client.push.$put({
      json: { endpoint: subscription.endpoint, keys: { auth, p256dh } },
    })
  );
}

export async function stopPush() {
  const { pushManager } = await navigator.serviceWorker.ready;

  const subscription = await pushManager.getSubscription();

  await subscription?.unsubscribe();
}
