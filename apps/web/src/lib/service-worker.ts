import { inDesktopApp, inPhoneApp } from './native';

export async function installServiceWorker() {
  if ('serviceWorker' in navigator && !inDesktopApp() && !inPhoneApp()) {
    await navigator.serviceWorker.register('/sw.js');
  }
}
