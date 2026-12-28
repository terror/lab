import { SettingRow } from '@/components/settings/setting-row';
import { ConfirmDialog } from '@/components/shared/confirm-dialog';
import { LoadError } from '@/components/shared/load-error';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { ListSkeleton } from '@/components/ui/list-row';
import { PageHeader } from '@/components/ui/page';
import { Pills } from '@/components/ui/pills';
import { Switch } from '@/components/ui/switch';
import {
  type ComputerStatus,
  computerQueryOptions,
  useChooseFolder,
  useComputerAction,
  useComputerChange,
  useDevice,
} from '@/lib/data/computer';
import { useAdmin } from '@/lib/data/profile';
import { shortDate } from '@/lib/format';
import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { useState } from 'react';

type State = NonNullable<ComputerStatus['computer']>['state'];

const states: Record<State, string> = {
  aborted: 'Stopped',
  failed: 'Failed',
  pending: 'Starting',
  running: 'Running',
  snapshotting: 'Saving',
  stopped: 'Stopped',
  stopping: 'Stopping',
};

const networks: {
  description: string;
  label: string;
  value: ComputerStatus['network'];
}[] = [
  { description: 'Any website or service.', label: 'Full', value: 'full' },
  {
    description:
      'Only package registries such as PyPI, npm, GitHub, and crates.io.',
    label: 'Registries',
    value: 'registries',
  },
  { description: 'No outside connections.', label: 'None', value: 'none' },
];

function NetworkPicker({ value }: { value: ComputerStatus['network'] }) {
  const update = useComputerChange();

  const current = networks.find((network) => network.value === value);

  return (
    <SettingRow
      control={
        <Pills
          disabled={update.isPending}
          label='Internet access'
          onValueChange={(network) => update.mutate({ network })}
          options={networks}
          value={value}
        />
      }
      description={current?.description}
      label='Internet access'
    />
  );
}

type Mac = NonNullable<ComputerStatus['mac']>;

type Place = 'cloud' | 'here' | 'other';

const places: Record<Place, string> = {
  cloud: 'A private computer in the cloud, separate from your own files.',
  here: 'Your own files and tools on this Mac, while the Lab app is open.',
  other: 'The files and tools on that Mac, while the Lab app is open on it.',
};

function placeOf(mac: Mac | null, here: string | undefined): Place {
  if (!mac) {
    return 'cloud';
  }

  return mac.id === here ? 'here' : 'other';
}

function PlacePicker({ mac }: { mac: Mac | null }) {
  const choose = useChooseFolder();
  const update = useComputerChange();
  const device = useDevice();

  const place = placeOf(mac, device?.id);

  if (!device && !mac) {
    return null;
  }

  const onValueChange = (next: Place) => {
    if (next === place) {
      return;
    }

    if (next === 'here') {
      choose.mutate(true);
    } else if (next === 'cloud') {
      update.mutate({ mac: null });
    }
  };

  const options: { label: string; value: Place }[] = [
    { label: 'Cloud', value: 'cloud' },
    ...(mac && place === 'other'
      ? [{ label: mac.name, value: 'other' as const }]
      : []),
    ...(device ? [{ label: 'This Mac', value: 'here' as const }] : []),
  ];

  return (
    <SettingRow
      control={
        <Pills
          disabled={choose.isPending || update.isPending}
          label='Where Lab works'
          onValueChange={onValueChange}
          options={options}
          value={place}
        />
      }
      description={places[place]}
      label='Where Lab works'
    />
  );
}

function MacDetails({ mac }: { mac: Mac }) {
  const choose = useChooseFolder();
  const update = useComputerChange();
  const device = useDevice();

  const { ask, connected, folder, id, name } = mac;

  return (
    <>
      <SettingRow
        control={
          device?.id === id && (
            <Button
              disabled={choose.isPending}
              onClick={() => choose.mutate(ask)}
              size='sm'
              variant='outline'
            >
              Change
            </Button>
          )
        }
        description={folder.replace(/^\/Users\/[^/]+/, '~')}
        label='Folder'
      />
      <SettingRow
        control={
          <Switch
            checked={ask}
            disabled={update.isPending}
            id='ask'
            onCheckedChange={(next) =>
              update.mutate({ mac: { ask: next, folder, id, name } })
            }
          />
        }
        description={
          ask
            ? 'You approve each command and file change.'
            : 'Lab runs commands and changes files on its own.'
        }
        htmlFor='ask'
        label='Ask before changes'
      />
      <SettingRow
        control={
          <span className='pr-1.5'>
            {connected ? 'Connected' : 'Not connected'}
          </span>
        }
        description={connected ? undefined : `Open the Lab app on ${name}.`}
        label='Status'
      />
    </>
  );
}

function NoComputer() {
  const admin = useAdmin();

  if (!admin) {
    return (
      <EmptyState
        description='Ask the admin to set one up.'
        title='No computer yet'
      />
    );
  }

  return (
    <EmptyState
      action={
        <Button asChild size='sm' variant='outline'>
          <Link replace search={{ section: 'providers' }} state to='/settings'>
            Open Providers
          </Link>
        </Button>
      }
      description='Connect a computer provider such as Vercel Sandbox, and Lab sets one up the first time it needs it.'
      title='No computer yet'
    />
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className='flex items-center justify-between gap-4 text-sm'>
      <span className='text-muted-foreground'>{label}</span>
      <span>{value}</span>
    </div>
  );
}

function Cloud({ status }: { status: ComputerStatus }) {
  const [confirming, setConfirming] = useState(false);

  const stop = useComputerAction('stop');
  const reset = useComputerAction('reset');

  const { computer, provider } = status;

  if (!provider) {
    return <NoComputer />;
  }

  return (
    <div className='flex flex-col gap-6'>
      <ul className='flex flex-col'>
        <NetworkPicker value={status.network} />
      </ul>
      <div className='flex flex-col gap-3'>
        <Row label='Provider' value={provider} />
        <Row
          label='Status'
          value={computer ? states[computer.state] : 'Not created yet'}
        />
        {computer && (
          <Row label='Created' value={shortDate(computer.createdAt)} />
        )}
      </div>
      <div className='flex gap-2'>
        <Button
          disabled={computer?.state !== 'running' || stop.isPending}
          onClick={() => stop.mutate()}
          size='sm'
          variant='secondary'
        >
          Stop
        </Button>
        <Button
          disabled={!computer || reset.isPending}
          onClick={() => setConfirming(true)}
          size='sm'
          variant='ghost'
        >
          Reset computer
        </Button>
      </div>
      <ConfirmDialog
        action='Reset'
        description='Every file and installed package on it will be deleted. Lab creates a fresh computer the next time it needs one. This can’t be undone.'
        onConfirm={() => reset.mutate()}
        onOpenChange={setConfirming}
        open={confirming}
        title='Reset the computer?'
      />
    </div>
  );
}

function Details({ status }: { status: ComputerStatus }) {
  const { mac } = status;

  return (
    <div className='flex flex-col gap-0.5'>
      <ul className='flex flex-col gap-0.5'>
        <PlacePicker mac={mac} />
        {mac && <MacDetails mac={mac} />}
      </ul>
      {!mac && <Cloud status={status} />}
    </div>
  );
}

export function Computer() {
  const status = useQuery(computerQueryOptions);

  return (
    <>
      <PageHeader
        description='Your own computer for code and files. Nobody else in Lab can use it.'
        title='Computer'
      />
      {status.isPending && <ListSkeleton />}
      {status.isLoadingError && (
        <LoadError onRetry={() => status.refetch()} subject='the computer' />
      )}
      {status.data && <Details status={status.data} />}
    </>
  );
}
