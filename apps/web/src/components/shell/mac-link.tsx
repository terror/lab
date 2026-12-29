import {
  computerPlacesQueryOptions,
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
  const { data: places } = useQuery(computerPlacesQueryOptions);
  const { mutate: change } = useComputerChange();

  const shared = device?.folder ? device.id : undefined;

  const linked = shared !== undefined && places?.mac?.id === shared;

  const mac = linked ? places?.mac : undefined;

  const ask = device?.ask;

  useEffect(() => {
    if (mac && ask !== undefined && mac.ask !== ask) {
      const { folder, id, name } = mac;

      change({ mac: { ask, folder, id, name } });
    }
  }, [ask, change, mac]);

  const left = shared !== undefined && places !== undefined && !linked;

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
