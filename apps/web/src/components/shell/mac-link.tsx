import {
  computerQueryOptions,
  deviceQueryOptions,
  useComputerChange,
  useDevice,
} from '@/lib/data/computer';
import { connectMac } from '@/lib/mac';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';

export function MacLink() {
  const queryClient = useQueryClient();
  const device = useDevice();
  const { data: status } = useQuery(computerQueryOptions);
  const { mutate: change } = useComputerChange();

  const shared = device?.folder ? device.id : undefined;

  const linked = shared !== undefined && status?.mac?.id === shared;

  const mac = linked ? status?.mac : undefined;

  const ask = device?.ask;

  useEffect(() => {
    if (mac && ask !== undefined && mac.ask !== ask) {
      const { folder, id, name } = mac;

      change({ mac: { ask, folder, id, name } });
    }
  }, [ask, change, mac]);

  const left = shared !== undefined && status !== undefined && !linked;

  useEffect(() => {
    if (!linked) {
      return undefined;
    }

    return connectMac(
      shared,
      () => void queryClient.invalidateQueries(computerQueryOptions)
    );
  }, [linked, queryClient, shared]);

  useEffect(() => {
    if (left) {
      void window.labDesktop
        ?.invoke('computer_leave')
        .then(() => queryClient.invalidateQueries(deviceQueryOptions))
        .catch(() => {});
    }
  }, [left, queryClient]);

  return null;
}
