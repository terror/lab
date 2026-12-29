import { ConfirmDialog } from '@/components/shared/confirm-dialog';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { IconButton } from '@/components/ui/icon-button';
import { ListRow } from '@/components/ui/list-row';
import { Switch } from '@/components/ui/switch';
import {
  type Connector,
  authorizeUrl,
  deleteConnector,
  reconnectConnector,
  setConnectorEnabled,
  trustConnector,
  useConnectorsUpdate,
} from '@/lib/data/connectors';
import { cn } from '@/lib/utils';
import { assertNever } from '@lab/protocol/assert';
import { ChevronRight, Ellipsis } from 'lucide-react';
import { useState } from 'react';

import { Identity } from './connector-identity';
import { KeyDialog } from './connector-key';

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
  onChangeKey,
  onReconnect,
  reconnecting,
}: {
  connector: Connector;
  onChangeKey: () => void;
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
      return connector.hasKey ? (
        <Button
          className='max-sm:ml-12 max-sm:self-start'
          onClick={onChangeKey}
          size='sm'
          variant='outline'
        >
          Change API key
        </Button>
      ) : (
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

export function ConnectorRow({ connector }: { connector: Connector }) {
  const toggle = useConnectorsUpdate(setConnectorEnabled);
  const reconnect = useConnectorsUpdate(reconnectConnector);
  const remove = useConnectorsUpdate(deleteConnector);
  const trust = useConnectorsUpdate(trustConnector);

  const [changingKey, setChangingKey] = useState(false);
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
              onChangeKey={() => setChangingKey(true)}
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
                {connector.hasKey && (
                  <DropdownMenuItem onSelect={() => setChangingKey(true)}>
                    Change API key
                  </DropdownMenuItem>
                )}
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
          description={`Lab will disconnect from ${connector.name} and forget its ${connector.hasKey ? 'API key' : 'sign-in'}. This can’t be undone.`}
          onConfirm={() => remove.mutate(connector.id)}
          onOpenChange={setConfirming}
          open={confirming}
          title={`Delete ${connector.name}?`}
        />
        <KeyDialog
          connector={connector}
          onOpenChange={setChangingKey}
          open={changingKey}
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
