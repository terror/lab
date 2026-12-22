import { ConfirmDialog } from '@/components/shared/confirm-dialog';
import { ConnectorLogo } from '@/components/shared/connector-logo';
import { LoadError } from '@/components/shared/load-error';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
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
import {
  Field,
  FieldError,
  FieldGroup,
  FieldLabel,
} from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { ListRow, ListSkeleton } from '@/components/ui/list-row';
import { PageHeader } from '@/components/ui/page';
import { Switch } from '@/components/ui/switch';
import {
  type Connector,
  type ConnectorFields,
  connectorsQueryOptions,
  createConnector,
  deleteConnector,
  reconnectConnector,
  setConnectorEnabled,
  trustConnector,
  useConnectorsUpdate,
} from '@/lib/data/connectors';
import { cn } from '@/lib/utils';
import { CONNECTOR_NAME_LENGTH } from '@lab/server/lengths';
import { useQuery } from '@tanstack/react-query';
import { ChevronRight, Ellipsis, Plus } from 'lucide-react';
import {
  type ComponentProps,
  type ReactNode,
  type SubmitEvent,
  useState,
} from 'react';

function AddConnector({ onClose }: { onClose: () => void }) {
  const [fields, setFields] = useState<ConnectorFields>({ name: '', url: '' });

  const create = useConnectorsUpdate(createConnector, true);

  const edit = (key: keyof ConnectorFields) => (value: string) =>
    setFields((current) => ({ ...current, [key]: value }));

  const onSubmit = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    create.mutate(fields, { onSuccess: onClose });
  };

  return (
    <form
      aria-label='Connector'
      className='flex flex-col gap-6'
      onSubmit={onSubmit}
    >
      <DialogHeader>
        <DialogTitle>Add connector</DialogTitle>
        <DialogDescription>
          Connect a remote MCP server by its URL. If it needs you to sign in,
          Lab will ask after you add it.
        </DialogDescription>
      </DialogHeader>
      <FieldGroup>
        <Field>
          <FieldLabel htmlFor='connector-name'>Name</FieldLabel>
          <Input
            autoComplete='off'
            data-1p-ignore
            id='connector-name'
            maxLength={CONNECTOR_NAME_LENGTH}
            onChange={(event) => edit('name')(event.target.value)}
            value={fields.name}
          />
        </Field>
        <Field>
          <FieldLabel htmlFor='connector-url'>URL</FieldLabel>
          <Input
            autoComplete='off'
            data-1p-ignore
            id='connector-url'
            inputMode='url'
            onChange={(event) => edit('url')(event.target.value)}
            placeholder='https://example.com/mcp'
            value={fields.url}
          />
        </Field>
        {create.error && <FieldError>{create.error.message}</FieldError>}
      </FieldGroup>
      <DialogFooter>
        <Button onClick={onClose} type='button' variant='ghost'>
          Cancel
        </Button>
        <Button
          disabled={
            !fields.name.trim() || !fields.url.trim() || create.isPending
          }
          type='submit'
        >
          {create.isPending ? 'Connecting…' : 'Add'}
        </Button>
      </DialogFooter>
    </form>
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
    label: ({ tools }) =>
      `${tools.length} ${tools.length === 1 ? 'tool' : 'tools'}`,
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
            {connector.status === 'unauthorized' && (
              <Button
                asChild
                className='max-sm:ml-12 max-sm:self-start'
                size='sm'
                variant='outline'
              >
                <a href={`/api/connectors/${connector.id}/authorize`}>
                  Sign in
                </a>
              </Button>
            )}
            {connector.status === 'error' && (
              <Button
                className='max-sm:ml-12 max-sm:self-start'
                disabled={reconnect.isPending}
                onClick={() => reconnect.mutate(connector.id)}
                size='sm'
                variant='outline'
              >
                Reconnect
              </Button>
            )}
          </div>
          <div className='flex h-10 items-center gap-3 pointer-coarse:gap-5'>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  aria-label={`Actions for ${connector.name}`}
                  className='hover-reveal group-hover/list-row:opacity-100 group-has-focus-visible/list-row:opacity-100'
                  size='icon-sm'
                  variant='quiet'
                >
                  <Ellipsis aria-hidden='true' />
                </Button>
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
          description='Add a remote MCP server by its URL to give Lab its tools.'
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
          {adding && <AddConnector onClose={() => setAdding(false)} />}
        </DialogContent>
      </Dialog>
    </>
  );
}
