import { SettingRow } from '@/components/settings/setting-row';
import { ConfirmDialog } from '@/components/shared/confirm-dialog';
import { CompactLoadError, LoadError } from '@/components/shared/load-error';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { ListSkeleton } from '@/components/ui/list-row';
import { PageHeader } from '@/components/ui/page';
import { Pills } from '@/components/ui/pills';
import { Skeleton } from '@/components/ui/skeleton';
import { Switch } from '@/components/ui/switch';
import {
  type CloudComputer,
  type ComputerStatus,
  cloudComputerQueryOptions,
  computerQueryOptions,
  useAskFirst,
  useChooseFolder,
  useComputerAction,
  useComputerChange,
  useDevice,
} from '@/lib/data/computer';
import { useAdmin } from '@/lib/data/profile';
import { homePath, shortDate } from '@/lib/format';
import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { type ReactNode, useId, useState } from 'react';

const states: Record<CloudComputer['state'], string> = {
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
  {
    description:
      'Lab can download packages, and asks before reaching any other site.',
    label: 'Ask first',
    value: 'ask',
  },
  {
    description:
      'Any site, without asking. Something Lab reads could trick it into sending your files there.',
    label: 'Full',
    value: 'any',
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

function MacSwitch({ checked, label }: { checked: boolean; label: string }) {
  const choose = useChooseFolder();
  const update = useComputerChange();

  const id = useId();

  return (
    <SettingRow
      control={
        <Switch
          checked={checked}
          disabled={choose.isPending || update.isPending}
          id={id}
          onCheckedChange={(on) =>
            on ? choose.mutate() : update.mutate({ mac: null })
          }
        />
      }
      description='Your own files and tools, while the Lab app is open on it.'
      htmlFor={id}
      label={label}
    />
  );
}

function askDescription({ ask, here }: { ask: boolean; here: boolean }) {
  const effect = ask
    ? 'You approve each command and file change on the Mac.'
    : 'Lab runs commands and changes files on its own.';

  return here ? effect : `${effect} Change this on the Mac.`;
}

function MacDetails({ mac }: { mac: Mac }) {
  const askFirst = useAskFirst();
  const choose = useChooseFolder();
  const device = useDevice();

  const { connected, folder, id, name } = mac;

  const here = device?.id === id;

  const ask = here ? device.ask : mac.ask;

  return (
    <>
      <SettingRow
        control={
          here && (
            <Button
              disabled={choose.isPending}
              onClick={() => choose.mutate()}
              size='sm'
              variant='outline'
            >
              Change
            </Button>
          )
        }
        description={homePath(folder)}
        label='Folder'
      />
      <SettingRow
        control={
          <Switch
            checked={ask}
            disabled={!here || askFirst.isPending}
            id='ask'
            onCheckedChange={(next) => askFirst.mutate(next)}
          />
        }
        description={askDescription({ ask, here })}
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

function CloudState() {
  const cloud = useQuery(cloudComputerQueryOptions);

  if (cloud.isPending) {
    return <Skeleton aria-busy='true' className='h-5' />;
  }

  if (cloud.isLoadingError) {
    return (
      <CompactLoadError
        onRetry={() => cloud.refetch()}
        subject='the cloud computer'
      />
    );
  }

  const computer = cloud.data?.computer;

  return (
    <>
      <Row
        label='Status'
        value={computer ? states[computer.state] : 'Not created yet'}
      />
      {computer && (
        <Row label='Created' value={shortDate(computer.createdAt)} />
      )}
    </>
  );
}

function Cloud({ network, provider }: ComputerStatus) {
  const [confirming, setConfirming] = useState(false);

  const computer = useQuery(cloudComputerQueryOptions).data?.computer;

  const stop = useComputerAction('stop');
  const reset = useComputerAction('reset');

  if (!provider) {
    return <NoComputer />;
  }

  return (
    <div className='flex flex-col gap-6'>
      <ul className='flex flex-col'>
        <NetworkPicker value={network} />
      </ul>
      <div className='flex flex-col gap-3'>
        <Row label='Provider' value={provider} />
        <CloudState />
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

function Section({ children, title }: { children: ReactNode; title: string }) {
  return (
    <section className='flex flex-col gap-3'>
      <h2 className='text-sm text-muted-foreground'>{title}</h2>
      {children}
    </section>
  );
}

function Details({ status }: { status: ComputerStatus }) {
  const device = useDevice();

  const { mac } = status;

  if (!device && !mac) {
    return <Cloud {...status} />;
  }

  const here = mac !== null && mac.id === device?.id;

  return (
    <div className='flex flex-col gap-8'>
      <Section title='Your Mac'>
        <ul className='flex flex-col gap-0.5'>
          {mac && <MacSwitch checked label={here ? 'This Mac' : mac.name} />}
          {mac && <MacDetails mac={mac} />}
          {device && !here && <MacSwitch checked={false} label='This Mac' />}
        </ul>
      </Section>
      <Section title='Cloud computer'>
        <Cloud {...status} />
      </Section>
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
