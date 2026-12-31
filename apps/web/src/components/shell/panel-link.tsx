import { tellPanel } from '@/lib/extension/panel';
import { useDark } from '@/lib/feel/dark';
import { useRouterState } from '@tanstack/react-router';
import { useEffect } from 'react';

export function PanelLink() {
  const dark = useDark();
  const path = useRouterState({ select: ({ location }) => location.href });

  useEffect(() => tellPanel({ dark, path }), [dark, path]);

  return null;
}
