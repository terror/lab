import { inDesktopApp } from '@/lib/native';
import { queryOptions, useQuery } from '@tanstack/react-query';
import type { InferRequestType, InferResponseType } from 'hono/client';
import { z } from 'zod';

import { call, client } from './client';
import { useRefreshMutation } from './mutations';

export type ComputerStatus = InferResponseType<
  typeof client.computer.$get,
  200
>;

type Change = InferRequestType<typeof client.computer.$patch>['json'];

export const computerQueryOptions = queryOptions({
  queryKey: ['computer'],
  queryFn: ({ signal }) =>
    call(client.computer.$get(undefined, { init: { signal } })),
});

const deviceSchema = z.object({
  folder: z.string().nullable(),
  id: z.string(),
  name: z.string(),
});

export const deviceQueryKey = ['computer-device'];

export function useDevice() {
  return useQuery({
    enabled: inDesktopApp(),
    queryFn: async () =>
      deviceSchema.parse(await window.labDesktop?.invoke('computer_device')),
    queryKey: deviceQueryKey,
    retry: false,
    staleTime: Infinity,
  }).data;
}

function changeComputer(json: Change) {
  return call(client.computer.$patch({ json }));
}

export function useComputerChange() {
  return useRefreshMutation(changeComputer, {
    set: computerQueryOptions.queryKey,
  });
}

export function useChooseFolder() {
  return useRefreshMutation(
    async (ask: boolean) => {
      const device = deviceSchema
        .nullable()
        .parse(await window.labDesktop?.invoke('computer_choose'));

      if (!device?.folder) {
        return undefined;
      }

      const { folder, id, name } = device;

      return {
        device,
        status: await changeComputer({ mac: { ask, folder, id, name } }),
      };
    },
    {
      onSuccess: async (chosen, queryClient) => {
        if (chosen) {
          await queryClient.cancelQueries(computerQueryOptions);

          queryClient.setQueryData(
            computerQueryOptions.queryKey,
            chosen.status
          );
          queryClient.setQueryData(deviceQueryKey, chosen.device);
        }
      },
    }
  );
}

export function useComputerAction(action: 'reset' | 'stop') {
  return useRefreshMutation(
    () =>
      call(
        action === 'stop'
          ? client.computer.stop.$post()
          : client.computer.$delete()
      ),
    { invalidate: [computerQueryOptions.queryKey] }
  );
}
