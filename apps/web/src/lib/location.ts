import { useRouter, useRouterState } from '@tanstack/react-router';

export function usePath() {
  return useRouterState({ select: ({ location }) => location.pathname });
}

export function useCurrentPath() {
  const router = useRouter();

  return () => router.state.location.pathname;
}
