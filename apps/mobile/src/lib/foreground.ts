import { useSyncExternalStore } from 'react';
import { AppState } from 'react-native';

function subscribe(listener: () => void) {
  const subscription = AppState.addEventListener('change', listener);

  return () => subscription.remove();
}

export function useActive() {
  return useSyncExternalStore(
    subscribe,
    () => AppState.currentState === 'active'
  );
}

export function onReturn(back: () => void) {
  let away = false;

  return subscribe(() => {
    if (AppState.currentState === 'background') {
      away = true;
    } else if (AppState.currentState === 'active' && away) {
      away = false;
      back();
    }
  });
}
