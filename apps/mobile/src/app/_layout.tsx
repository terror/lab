import {
  createQueryClient,
  refetchOnForeground,
  refetchOnReconnect,
} from '@/lib/app-state';
import { restoreTheme } from '@/lib/appearance';
import { authClient, enterAccount } from '@/lib/auth';
import { useNavigationTheme } from '@/lib/theme';
import { QueryClientProvider } from '@tanstack/react-query';
import { Stack, ThemeProvider } from 'expo-router';

const queryClient = createQueryClient();

refetchOnForeground();

refetchOnReconnect();

restoreTheme();

export default function Layout() {
  const theme = useNavigationTheme();

  const { data, isPending } = authClient.useSession();

  if (isPending && !data) {
    return null;
  }

  if (data) {
    enterAccount(data.user.id, queryClient);
  }

  const signedIn = data !== null;

  return (
    <QueryClientProvider client={queryClient}>
      <ThemeProvider value={theme}>
        <Stack
          screenOptions={{ statusBarStyle: theme.dark ? 'light' : 'dark' }}
        >
          <Stack.Protected guard={signedIn}>
            <Stack.Screen name='index' options={{ title: 'Chats' }} />
            <Stack.Screen name='[...path]' options={{ title: '' }} />
            <Stack.Screen name='new' options={{ title: '' }} />
            <Stack.Screen
              name='new-shared'
              options={{ presentation: 'modal', title: 'New shared chat' }}
            />
          </Stack.Protected>
          <Stack.Protected guard={!signedIn}>
            <Stack.Screen name='sign-in' options={{ headerShown: false }} />
          </Stack.Protected>
        </Stack>
      </ThemeProvider>
    </QueryClientProvider>
  );
}
