import {
  type DesktopDevice,
  desktop,
  inDesktopApp,
} from '@/lib/desktop/native';
import type { ComputerPlace } from '@lab/protocol/details';
import {
  type QueryClient,
  queryOptions,
  useQuery,
} from '@tanstack/react-query';
import type { InferRequestType, InferResponseType } from 'hono/client';

import { call, client } from './client';
import { useRefreshMutation } from './mutations';

export type ComputerStatus = InferResponseType<
  typeof client.computer.$get,
  200
>;

export type CloudComputer = NonNullable<
  InferResponseType<typeof client.computer.cloud.$get, 200>['computer']
>;

type Change = InferRequestType<typeof client.computer.$patch>['json'];

export const computerQueryOptions = queryOptions({
  queryKey: ['computer'],
  queryFn: ({ signal }) =>
    call(client.computer.$get(undefined, { init: { signal } })),
});

export const cloudComputerQueryOptions = queryOptions({
  queryKey: ['cloud-computer'],
  queryFn: ({ signal }) =>
    call(client.computer.cloud.$get(undefined, { init: { signal } })),
});

export const computerPlacesQueryOptions = queryOptions({
  queryKey: [...computerQueryOptions.queryKey, 'places'],
  queryFn: ({ signal }) =>
    call(client.computer.places.$get(undefined, { init: { signal } })),
});

export function useComputerSwitch(
  computer:
    | {
        disabled?: boolean;
        onChange: (place: ComputerPlace) => void;
        value: ComputerPlace;
      }
    | undefined
) {
  const { data } = useQuery({
    ...computerPlacesQueryOptions,
    enabled: computer !== undefined,
  });

  if (!computer || computer.disabled || !data?.cloud) {
    return undefined;
  }

  const { onChange, value } = computer;

  if (value === 'cloud' && !data.mac?.connected) {
    return undefined;
  }

  return {
    change: () => onChange(value === 'mac' ? 'cloud' : 'mac'),
    now: value,
  };
}

function shownDevice({ ask = true, ...device }: DesktopDevice) {
  return { ...device, ask };
}

export const deviceQueryOptions = queryOptions({
  queryFn: async () => shownDevice(await desktop.device()),
  queryKey: ['computer-device'],
  retry: false,
  staleTime: Infinity,
});

export function useDevice() {
  return useQuery({ ...deviceQueryOptions, enabled: inDesktopApp() }).data;
}

function changeComputer(json: Change) {
  return call(client.computer.$patch({ json }));
}

async function showSaved(
  saved: Awaited<ReturnType<typeof changeComputer>>,
  queryClient: QueryClient
) {
  await queryClient.cancelQueries(computerQueryOptions);

  queryClient.setQueryData(
    computerQueryOptions.queryKey,
    (status) => status && { ...status, ...saved }
  );
  queryClient.setQueryData(
    computerPlacesQueryOptions.queryKey,
    (places) => places && { ...places, mac: saved.mac }
  );
}

export function useComputerChange() {
  return useRefreshMutation(changeComputer, {
    invalidate: [computerQueryOptions.queryKey],
    onSuccess: showSaved,
  });
}

export function useChooseFolder() {
  return useRefreshMutation(
    async () => {
      const chosen = await desktop.chooseFolder();

      const device = chosen && shownDevice(chosen);

      if (!device?.folder) {
        return undefined;
      }

      const { ask, folder, id, name } = device;

      return {
        device,
        saved: await changeComputer({ mac: { ask, folder, id, name } }),
      };
    },
    {
      invalidate: [computerQueryOptions.queryKey, deviceQueryOptions.queryKey],
      onSuccess: async (chosen, queryClient) => {
        if (chosen) {
          await showSaved(chosen.saved, queryClient);

          queryClient.setQueryData(deviceQueryOptions.queryKey, chosen.device);
        }
      },
    }
  );
}

export function useAskFirst() {
  return useRefreshMutation(
    async (ask: boolean) => shownDevice(await desktop.askFirst({ ask })),
    { set: deviceQueryOptions.queryKey }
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
    { invalidate: [cloudComputerQueryOptions.queryKey] }
  );
}
