import {
  computerQueryOptions,
  deviceQueryOptions,
  useComputerChange,
  useDevice,
} from '@/lib/data/computer';
import { connectMac } from '@/lib/desktop/mac';
import { desktop } from '@/lib/desktop/native';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';

export function MacLink() {
  const queryClient = useQueryClient();
  const device = useDevice();
  const { data: status } = useQuery(computerQueryOptions);
  const { mutate: change } = useComputerChange();

  const shared = device?.folder ? device.id : undefined;

  const linked = shared !== undefined && status?.mac?.id === shared;

  const mac = linked ? status.mac : undefined;

  useEffect(() => {
    if (!mac || !device?.folder) {
      return;
    }

    const { ask, folder, id, name } = device;

    if (mac.ask !== ask || mac.folder !== folder || mac.name !== name) {
      change({ mac: { ask, folder, id, name } });
    }
  }, [change, device, mac]);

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
      void desktop
        .leave()
        .then(() => queryClient.invalidateQueries(deviceQueryOptions))
        .catch(() => {});
    }
  }, [left, queryClient]);

  return null;
}
