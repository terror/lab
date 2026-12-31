import { useNavigate, useRouter, useRouterState } from '@tanstack/react-router';
import { useCallback, useEffect, useEffectEvent } from 'react';

import type { SettingsSection } from './data/settings';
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

export function useCloseOnLeave(open: boolean, onClose: () => void) {
  const router = useRouter();

  const close = useEffectEvent(onClose);

  useEffect(() => {
    if (!open) {
      return undefined;
    }

    return router.subscribe('onBeforeNavigate', (change) => {
      if (change.pathChanged || !change.hrefChanged) {
        close();
      }
    });
  }, [open, router]);
}

export function useAddressError(describe: (error: string) => string) {
  const { history } = useRouter();

  useEffect(() => {
    const { href, state } = history.location;

    const url = new URL(href, window.location.origin);
    const error = url.searchParams.get('error');

    if (!error) {
      return;
    }

    url.searchParams.delete('error');
    url.searchParams.delete('error_description');

    history.replace(`${url.pathname}${url.search}${url.hash}`, state);

    notifyError(describe(error));
  }, [describe, history]);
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
