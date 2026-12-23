import { onNative } from '@/lib/native';
import { queryOptions, useMutation, useQuery } from '@tanstack/react-query';
import { useEffect, useEffectEvent } from 'react';
import { toast } from 'sonner';
import { z } from 'zod';

const CHECKING = 'checking-for-updates';

const HOUR = 60 * 60 * 1000;

const versionSchema = z.string().nullable();

const appUpdateQueryOptions = queryOptions({
  queryFn: async () =>
    versionSchema.parse(await window.labDesktop?.invoke('check_for_update')),
  queryKey: ['app-update'],
  refetchInterval: HOUR,
  retry: false,
  staleTime: HOUR,
});

async function installUpdate() {
  try {
    await window.labDesktop?.invoke('install_update');
  } catch (cause) {
    throw new Error('Couldn’t update the Lab app. Try again.', { cause });
  }
}

export function AppUpdates() {
  const { data: version, refetch } = useQuery(appUpdateQueryOptions);
  const { mutate: install } = useMutation({ mutationFn: installUpdate });

  const offer = useEffectEvent(() => {
    toast('A new version of the Lab app is available.', {
      action: {
        label: 'Restart',
        onClick: (event) => {
          event.preventDefault();
          install();
        },
      },
      duration: Infinity,
      id: 'app-update',
    });
  });

  const check = useEffectEvent(async () => {
    toast.loading('Checking for updates…', { id: CHECKING });

    const { data, isError } = await refetch();

    toast.dismiss(CHECKING);

    if (isError) {
      toast.error('Couldn’t check for updates. Try again.');
    } else if (data) {
      offer();
    } else {
      toast('Lab is up to date.');
    }
  });

  useEffect(() => {
    if (version) {
      offer();
    }
  }, [version]);

  useEffect(
    () =>
      onNative('lab:command', (command) => {
        if (command === 'check-for-updates') {
          void check();
        }
      }),
    []
  );

  return null;
}
