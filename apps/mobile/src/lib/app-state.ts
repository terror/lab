import {
  QueryClient,
  focusManager,
  onlineManager,
} from '@tanstack/react-query';
import { addNetworkStateListener } from 'expo-network';
import { AppState } from 'react-native';

export function createQueryClient() {
  return new QueryClient({
    defaultOptions: {
      mutations: { networkMode: 'always' },
      queries: { networkMode: 'always', refetchOnReconnect: true },
    },
  });
}

export function refetchOnForeground() {
  focusManager.setEventListener((onFocus) => {
    const subscription = AppState.addEventListener('change', (status) =>
      onFocus(status === 'active')
    );

    return () => subscription.remove();
  });
}

export function refetchOnReconnect() {
  onlineManager.setEventListener((setOnline) => {
    const subscription = addNetworkStateListener(({ isConnected }) =>
      setOnline(isConnected !== false)
    );

    return () => subscription.remove();
  });
}
