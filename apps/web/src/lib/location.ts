import { useRouter, useRouterState } from '@tanstack/react-router';

export function usePath() {
  return useRouterState({ select: ({ location }) => location.pathname });
}

export function useShownPath() {
  return useRouterState({ select: ({ matches }) => matches.at(-1)?.pathname });
}

export function usePathId(section: 'c' | 'projects') {
  const [, root, id] = /^\/(c|projects)\/(\d+)$/.exec(usePath()) ?? [];

  return root === section ? Number(id) : undefined;
}

export function useCurrentPath() {
  const router = useRouter();

  return () => router.state.location.pathname;
}
