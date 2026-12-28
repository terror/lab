import type { SettingsSection } from '@lab/client/settings';
import { useNavigate, useRouter, useRouterState } from '@tanstack/react-router';
import { useCallback, useEffect } from 'react';

import { notifyError } from './feel/notify';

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

  return useCallback(() => router.state.location.pathname, [router]);
}

export function useAddressError(describe: (error: string) => string) {
  useEffect(() => {
    const url = new URL(window.location.href);
    const error = url.searchParams.get('error');

    if (!error) {
      return;
    }

    url.searchParams.delete('error');
    url.searchParams.delete('error_description');

    window.history.replaceState(window.history.state, '', url);

    notifyError(describe(error));
  }, [describe]);
}

export function useOpenSettings() {
  const currentPath = useCurrentPath();
  const navigate = useNavigate();

  return useCallback(
    (section?: SettingsSection) => {
      const inside = currentPath() === '/settings';

      void navigate({
        replace: inside,
        search: { section },
        state: inside || undefined,
        to: '/settings',
      });
    },
    [currentPath, navigate]
  );
}
