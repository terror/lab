import { SearchProvider } from '@/components/search/search-provider';
import { BudgetAlert } from '@/components/settings/budget';
import { MacLink } from '@/components/shell/mac-link';
import { MenuBar } from '@/components/shell/menu-bar';
import { PageLoadError } from '@/components/shell/page-load-error';
import { PanelLink } from '@/components/shell/panel-link';
import { SignIn } from '@/components/shell/sign-in';
import { Updates } from '@/components/shell/updates';
import { enterAccount } from '@/lib/data/account';
import { authClient } from '@/lib/data/auth';
import { useStoredPreferences } from '@/lib/data/preferences';
import { PresenceBeat } from '@/lib/data/presence';
import { queryClient } from '@/lib/data/query-client';
import { inPanel } from '@/lib/extension/panel';
import { Alerts } from '@/lib/feel/alerts';
import { Badge } from '@/lib/feel/badge';
import { useFonts } from '@/lib/feel/fonts';
import { useThemeClass } from '@/lib/feel/theme';
import { inHomeScreenApp } from '@/lib/home-screen';
import { host } from '@/lib/host';
import { opensInPanel } from '@lab/protocol/extension';
import { Outlet, useMatches, useRouterState } from '@tanstack/react-router';
import { useState } from 'react';

const openPages: ReadonlySet<string> = new Set([
  '/changelog',
  '/docs/$',
  '/set-password',
]);

export function Root() {
  const open = useMatches({
    select: (matches) => openPages.has(matches.at(-1)?.routeId ?? ''),
  });

  const allowed = useRouterState({
    select: ({ location }) => !inPanel() || opensInPanel(location.pathname),
  });

  if (!allowed) {
    return null;
  }

  return (
    <>
      {open ? <Outlet /> : <Private />}
      {inPanel() && <PanelLink />}
    </>
  );
}

function Private() {
  const session = authClient.useSession();
  const [checked, setChecked] = useState(false);

  if (!checked && !session.isPending && !session.error) {
    setChecked(true);
  }

  if (session.data) {
    const { id } = session.data.user;

    return <SignedIn key={id} userId={id} />;
  }

  if (checked) {
    return <SignIn />;
  }

  return session.error ? (
    <PageLoadError onRetry={() => session.refetch()} />
  ) : null;
}

function SignedIn({ userId }: { userId: string }) {
  enterAccount(userId, queryClient);

  useStoredPreferences();
  useThemeClass();
  useFonts();

  return (
    <SearchProvider>
      <Outlet />
      <Updates />
      <BudgetAlert />
      <Alerts />
      <PresenceBeat />
      {host.can('computer.device') && <MacLink />}
      {host.can('activity.show') && <MenuBar />}
      {inHomeScreenApp() && <Badge />}
    </SearchProvider>
  );
}
