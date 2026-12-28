import {
  computerQueryKey,
  computerQueryOptions,
  deviceQueryKey,
  useDevice,
} from '@/lib/data/computer';
import { connectMac } from '@/lib/mac';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';

export function MacLink() {
  const queryClient = useQueryClient();
  const device = useDevice();
  const { data: status } = useQuery(computerQueryOptions);

  const shared = device?.folder ? device.id : undefined;

  const linked = shared !== undefined && status?.mac?.id === shared;

  const left = shared !== undefined && status !== undefined && !linked;

  useEffect(() => {
    if (!linked) {
      return undefined;
    }

    return connectMac(
      shared,
      () => void queryClient.invalidateQueries({ queryKey: computerQueryKey })
    );
  }, [linked, queryClient, shared]);

  useEffect(() => {
    if (left) {
      void window.labDesktop
        ?.invoke('computer_leave')
        .then(() => queryClient.invalidateQueries({ queryKey: deviceQueryKey }))
        .catch(() => {});
    }
  }, [left, queryClient]);

  return null;
}
