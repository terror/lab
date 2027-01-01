import { onCommand } from '@/lib/commands';
import { notify, notifyError, notifyWhile } from '@/lib/feel/notify';
import { host } from '@/lib/host';
import { queryOptions, useQuery } from '@tanstack/react-query';
import { useEffect, useEffectEvent } from 'react';

const HOUR = 60 * 60 * 1000;

const appUpdateQueryOptions = queryOptions({
  queryFn: () => host.call('update.check'),
  queryKey: ['app-update'],
  refetchInterval: HOUR,
  retry: false,
  staleTime: HOUR,
});

const toast = { duration: Infinity, id: 'app-update' };

function offer() {
  notify('A new version of the Lab app is available.', {
    ...toast,
    action: {
      label: 'Restart',
      onClick: (event) => {
        event.preventDefault();
        void restart();
      },
    },
  });
}

async function restart() {
  notify('Restarting…', { ...toast, action: undefined });

  try {
    await host.call('update.install');
  } catch {
    offer();
    notifyError('Couldn’t update the Lab app. Try again.');
  }
}

export function AppUpdates() {
  const { data: version, refetch } = useQuery(appUpdateQueryOptions);

  const check = useEffectEvent(async () => {
    const { data, isError } = await notifyWhile(
      'Checking for updates…',
      refetch()
    );

    if (isError) {
      notifyError('Couldn’t check for updates. Try again.');
    } else if (data) {
      offer();
    } else {
      notify('Lab is up to date.');
    }
  });

  useEffect(() => {
    if (version) {
      offer();
    }
  }, [version]);

  useEffect(
    () =>
      onCommand((command) => {
        if (command === 'check-for-updates') {
          void check();
        }
      }),
    []
  );

  return null;
}
