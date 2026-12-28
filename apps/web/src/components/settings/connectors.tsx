import { ConfirmDialog } from '@/components/shared/confirm-dialog';
import { ConnectorLogo } from '@/components/shared/connector-logo';
import { LoadError } from '@/components/shared/load-error';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { Dot } from '@/components/ui/dot';
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { EmptyState } from '@/components/ui/empty-state';
import { IconButton } from '@/components/ui/icon-button';
import { ListRow, ListSkeleton } from '@/components/ui/list-row';
import { PageHeader } from '@/components/ui/page';
import { Switch } from '@/components/ui/switch';
import {
  type Connector,
  authorizeUrl,
  connectorsQueryOptions,
  deleteConnector,
  reconnectConnector,
  setConnectorEnabled,
  trustConnector,
  useConnectorsUpdate,
} from '@/lib/data/connectors';
import { plural } from '@/lib/format';
import { useAddressError } from '@/lib/location';
import { cn } from '@/lib/utils';
import { assertNever } from '@lab/server/assert';
import { useQuery } from '@tanstack/react-query';
import { ChevronRight, Ellipsis, Plus } from 'lucide-react';
import { type ComponentProps, type ReactNode, useState } from 'react';

import { AddConnector, blankConnector } from './add-connector';

const signInErrors = new Map([
  [
    'expired',
    'Couldn’t sign in to the connector because the sign-in expired. Try again.',
  ],
  [
    'unexpected',
    'Couldn’t sign in to the connector because the answer came from an unexpected server. Try again.',
  ],
]);

function describeSignInError(error: string) {
  return (
    signInErrors.get(error) ?? 'Couldn’t sign in to the connector. Try again.'
  );
}

const statuses: Record<
  Connector['status'],
  {
    label: (connector: Connector) => string;
    tone: ComponentProps<typeof Dot>['tone'];
  }
> = {
  connected: {
    label: ({ tools }) => plural(tools.length, 'tool'),
    tone: 'on',
  },
  connecting: { label: () => 'Connecting…', tone: 'live' },
  error: { label: ({ error }) => error ?? 'Couldn’t connect', tone: 'failed' },
  off: { label: () => 'Off', tone: 'off' },
  unauthorized: {
    label: () => 'Sign in to use this connector',
    tone: 'attention',
  },
};

function Identity({
  children,
  connector,
}: {
  children?: ReactNode;
  connector: Connector;
}) {
  const { label, tone } = statuses[connector.status];

  const { host } = new URL(connector.url);

  const blocked =
    connector.status === 'error' || connector.status === 'unauthorized';

  const off = connector.status === 'off';

  return (
    <>
      <ConnectorLogo
        className={cn(off && 'text-muted-foreground')}
        host={host}
      />
      <span className='flex min-w-0 flex-1 flex-col'>
        <span
          className={cn(
            'flex items-center gap-1 font-medium',
            off && 'text-muted-foreground'
          )}
        >
          <span className='truncate'>{connector.name}</span>
          {children}
        </span>
        <span className='flex min-w-0 items-baseline text-muted-foreground sm:items-center'>
          <Dot className='mr-2' tone={tone} />
          <span
            className={cn(
              blocked ? 'max-sm:line-clamp-2 sm:truncate' : 'shrink-0',
              connector.status === 'error' && 'text-destructive'
            )}
          >
            {label(connector)}
          </span>
          <span className={cn('truncate', blocked && 'max-sm:hidden')}>
            <span aria-hidden='true' className='mx-1.5'>
              ·
            </span>
            {host}
          </span>
        </span>
      </span>
    </>
  );
}

function Tools({ tools }: Pick<Connector, 'tools'>) {
  return (
    <ul className='flex flex-col gap-3 pt-1 pb-3 pl-12 text-sm sm:gap-2.5'>
      {tools.map((tool) => (
        <li
          key={tool.name}
          className='flex flex-wrap items-baseline gap-x-5 sm:flex-nowrap'
        >
          <span className='min-w-0 flex-1 font-mono text-xs wrap-anywhere sm:w-42 sm:flex-none'>
            {tool.name}
          </span>
          <p className='line-clamp-2 text-muted-foreground max-sm:order-last max-sm:w-full sm:min-w-0 sm:flex-1'>
            {tool.description}
          </p>
          {tool.readOnly && (
            <span className='shrink-0 text-xs text-muted-foreground'>
              Read-only
            </span>
          )}
        </li>
      ))}
    </ul>
  );
}

function Remedy({
  connector,
  onReconnect,
  reconnecting,
}: {
  connector: Connector;
  onReconnect: () => void;
  reconnecting: boolean;
}) {
  switch (connector.status) {
    case 'connected':
    case 'connecting':
    case 'off':
      return null;
    case 'error':
      return (
        <Button
          className='max-sm:ml-12 max-sm:self-start'
          disabled={reconnecting}
          onClick={onReconnect}
          size='sm'
          variant='outline'
        >
          Reconnect
        </Button>
      );
    case 'unauthorized':
      return (
        <Button
          asChild
          className='max-sm:ml-12 max-sm:self-start'
          size='sm'
          variant='outline'
        >
          <a href={authorizeUrl(connector.id)}>Sign in</a>
        </Button>
      );
    default:
      return assertNever(connector.status);
  }
}

function ConnectorRow({ connector }: { connector: Connector }) {
  const toggle = useConnectorsUpdate(setConnectorEnabled);
  const reconnect = useConnectorsUpdate(reconnectConnector);
  const remove = useConnectorsUpdate(deleteConnector);
  const trust = useConnectorsUpdate(trustConnector);

  const [confirming, setConfirming] = useState(false);
  const [open, setOpen] = useState(false);
  const [trusting, setTrusting] = useState(false);

  const onTrustChange = (readOnly: boolean) => {
    if (readOnly) {
      setTrusting(true);
      return;
    }

    trust.mutate({ id: connector.id, readOnly });
  };

  return (
    <>
      <ListRow className='pr-1.5'>
        <div className='flex min-w-0 flex-1 items-start gap-3'>
          <div className='flex min-w-0 flex-1 flex-col gap-2 sm:flex-row sm:items-center sm:gap-3'>
            {connector.tools.length > 0 ? (
              <Button
                aria-expanded={open}
                className='h-auto min-w-0 flex-1 justify-start gap-3 border-0 p-0 text-left font-normal hover:bg-transparent aria-expanded:bg-transparent'
                onClick={() => setOpen(!open)}
                variant='ghost'
              >
                <Identity connector={connector}>
                  <ChevronRight
                    aria-hidden='true'
                    className={cn(
                      'size-3.5 text-muted-foreground transition-transform',
                      open && 'rotate-90'
                    )}
                  />
                </Identity>
              </Button>
            ) : (
              <div className='flex min-w-0 flex-1 items-center gap-3'>
                <Identity connector={connector} />
              </div>
            )}
            <Remedy
              connector={connector}
              onReconnect={() => reconnect.mutate(connector.id)}
              reconnecting={reconnect.isPending}
            />
          </div>
          <div className='flex h-10 items-center gap-3 pointer-coarse:gap-5'>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <IconButton
                  className='hover-reveal group-hover/list-row:opacity-100 group-has-focus-visible/list-row:opacity-100'
                  label={`Options for ${connector.name}`}
                  size='icon-sm'
                  tip='Options'
                >
                  <Ellipsis aria-hidden='true' />
                </IconButton>
              </DropdownMenuTrigger>
              <DropdownMenuContent align='end'>
                <DropdownMenuItem
                  disabled={!connector.enabled}
                  onSelect={() => reconnect.mutate(connector.id)}
                >
                  Reconnect
                </DropdownMenuItem>
                <DropdownMenuCheckboxItem
                  checked={connector.trustReadOnly}
                  disabled={trust.isPending}
                  onCheckedChange={onTrustChange}
                >
                  Trust read-only tools
                </DropdownMenuCheckboxItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  onSelect={() => setConfirming(true)}
                  variant='destructive'
                >
                  Delete
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
            <Switch
              aria-label={`Use ${connector.name}`}
              checked={connector.enabled}
              disabled={toggle.isPending}
              onCheckedChange={(enabled) =>
                toggle.mutate({ enabled, id: connector.id })
              }
            />
          </div>
        </div>
        <ConfirmDialog
          action='Delete'
          description={`Lab will disconnect from ${connector.name} and forget its sign-in. This can’t be undone.`}
          onConfirm={() => remove.mutate(connector.id)}
          onOpenChange={setConfirming}
          open={confirming}
          title={`Delete ${connector.name}?`}
        />
        <ConfirmDialog
          action='Trust'
          description={`Lab will use the tools ${connector.name} marks as read-only without asking you first. ${connector.name} decides which of its tools are read-only.`}
          onConfirm={() => trust.mutate({ id: connector.id, readOnly: true })}
          onOpenChange={setTrusting}
          open={trusting}
          title={`Trust ${connector.name}’s read-only tools?`}
          variant='default'
        />
      </ListRow>
      {open && connector.tools.length > 0 && (
        <li>
          <Tools tools={connector.tools} />
        </li>
      )}
    </>
  );
}

export function Connectors() {
  const connectors = useQuery(connectorsQueryOptions);

  const [adding, setAdding] = useState(false);
  const [fields, setFields] = useState(blankConnector);

  useAddressError(describeSignInError);

  return (
    <>
      <PageHeader
        actions={
          <Button onClick={() => setAdding(true)} size='sm'>
            <Plus aria-hidden='true' />
            Add connector
          </Button>
        }
        description='Tools from other services.'
        title='Connectors'
      />
      {connectors.isPending && <ListSkeleton />}
      {connectors.isLoadingError && (
        <LoadError onRetry={() => connectors.refetch()} subject='connectors' />
      )}
      {connectors.data?.connectors.length === 0 && (
        <EmptyState
          description='Connect a service like Notion or Todoist to give Lab its tools.'
          title='No connectors yet'
        />
      )}
      <ul className='flex flex-col gap-0.5'>
        {connectors.data?.connectors.map((connector) => (
          <ConnectorRow key={connector.id} connector={connector} />
        ))}
      </ul>
      <Dialog onOpenChange={setAdding} open={adding}>
        <DialogContent className='sm:max-w-lg'>
          {adding && (
            <AddConnector
              connectors={connectors.data?.connectors ?? []}
              fields={fields}
              onAdded={(added) =>
                setFields((current) =>
                  current === added ? blankConnector : current
                )
              }
              onChange={setFields}
              onClose={() => setAdding(false)}
            />
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
