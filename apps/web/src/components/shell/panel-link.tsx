import { authClient } from '@/lib/data/auth';
import { onPanelFiles, tellPanel } from '@/lib/extension/panel';
import { addPanelFiles, panelFilesWait } from '@/lib/extension/panel-files';
import { useDark } from '@/lib/feel/dark';
import { useNavigate, useRouterState } from '@tanstack/react-router';
import { useEffect } from 'react';

const OPENING = 1000;

export function PanelLink() {
  const dark = useDark();
  const navigate = useNavigate();
  const signedIn = Boolean(authClient.useSession().data);
  const path = useRouterState({ select: ({ location }) => location.href });

  useEffect(() => tellPanel({ dark, path, signedIn }), [dark, path, signedIn]);

  useEffect(() => {
    let timer: number | undefined;

    const stop = onPanelFiles((added) => {
      addPanelFiles(added);

      window.clearTimeout(timer);

      timer = window.setTimeout(() => {
        if (panelFilesWait()) {
          void navigate({ to: '/' });
        }
      }, OPENING);
    });

    return () => {
      stop();
      window.clearTimeout(timer);
    };
  }, [navigate]);

  return null;
}
