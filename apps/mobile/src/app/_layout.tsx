import { useColors } from '@/lib/colors';
import { queryClient } from '@/lib/query-client';
import { useServer } from '@/lib/server';
import { QueryClientProvider, focusManager } from '@tanstack/react-query';
import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import { useEffect, useMemo } from 'react';
import { AppState, useColorScheme } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { KeyboardProvider } from 'react-native-keyboard-controller';

function useTheme() {
  const colors = useColors();
  const base = useColorScheme() === 'dark' ? DarkTheme : DefaultTheme;

  return useMemo(
    () => ({
      ...base,
      colors: {
        ...base.colors,
        background: colors.background,
        border: colors.border,
        card: colors.background,
        primary: colors.foreground,
        text: colors.foreground,
      },
    }),
    [base, colors]
  );
}

export default function Layout() {
  const server = useServer();
  const theme = useTheme();

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) =>
      focusManager.setFocused(state === 'active')
    );

    return () => subscription.remove();
  }, []);

  return (
    <GestureHandlerRootView>
      <KeyboardProvider>
        <QueryClientProvider client={queryClient}>
          <ThemeProvider value={theme}>
            <Stack>
              <Stack.Protected guard={server !== undefined}>
                <Stack.Screen
                  name='index'
                  options={{ headerLargeTitleEnabled: true, title: 'Chats' }}
                />
                <Stack.Screen
                  name='chat/[id]'
                  options={{
                    headerBackButtonDisplayMode: 'minimal',
                    headerTransparent: true,
                    title: '',
                  }}
                />
              </Stack.Protected>
              <Stack.Protected guard={server === undefined}>
                <Stack.Screen name='sign-in' options={{ headerShown: false }} />
              </Stack.Protected>
            </Stack>
          </ThemeProvider>
        </QueryClientProvider>
      </KeyboardProvider>
    </GestureHandlerRootView>
  );
}
