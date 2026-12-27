import { call, client } from './data/client';
import { inDesktopApp, inPhoneApp } from './native';

export function usesPush() {
  return (
    navigator.maxTouchPoints > 0 &&
    'PushManager' in window &&
    !inDesktopApp() &&
    !inPhoneApp()
  );
}

export async function startPush() {
  const { key } = await call(client.push.$get());

  const { pushManager } = await navigator.serviceWorker.ready;

  const subscription = await pushManager.subscribe({
    applicationServerKey: key,
    userVisibleOnly: true,
  });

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
