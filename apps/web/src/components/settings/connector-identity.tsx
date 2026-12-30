import { ConnectorLogo } from '@/components/shared/connector-logo';
import { Dot } from '@/components/ui/dot';
import { countChoices } from '@/lib/data/connector-tools';
import type { Connector, ConnectorTool } from '@/lib/data/connectors';
import { plural } from '@/lib/format';
import { cn } from '@/lib/utils';
import { assertNever } from '@lab/protocol/assert';
import type { ComponentProps, ReactNode } from 'react';

const tones: Record<
  Connector['state']['kind'],
  ComponentProps<typeof Dot>['tone']
> = {
  connected: 'on',
  connecting: 'live',
  error: 'failed',
  off: 'off',
  unauthorized: 'attention',
};

function countTools(tools: readonly ConnectorTool[]) {
  const { off } = countChoices(tools);

  const total = plural(tools.length, 'tool');

  return off > 0 ? `${tools.length - off} of ${total}` : total;
}

function describeState({ hasKey, state }: Connector) {
  switch (state.kind) {
    case 'connected':
      return countTools(state.tools);
    case 'connecting':
      return 'Connecting…';
    case 'error':
      return state.message;
    case 'off':
      return 'Off';
    case 'unauthorized':
      return hasKey
        ? 'This API key doesn’t work'
        : 'Sign in to use this connector';
    default:
      return assertNever(state);
  }
}

export function connectorHost({ url }: Pick<Connector, 'url'>) {
  return new URL(url).host;
}

export function ConnectorStatus({
  children,
  connector,
}: {
  children?: ReactNode;
  connector: Connector;
}) {
  const { kind } = connector.state;

  const blocked = kind === 'error' || kind === 'unauthorized';

  return (
    <span className='flex min-w-0 items-baseline text-sm text-muted-foreground sm:items-center'>
      <Dot className='mr-2' tone={tones[kind]} />
      <span
        className={cn(
          blocked ? 'max-sm:line-clamp-2 sm:truncate' : 'shrink-0',
          kind === 'error' && 'text-destructive'
        )}
      >
        {describeState(connector)}
      </span>
      {children && (
        <span className={cn('truncate', blocked && 'max-sm:hidden')}>
          <span aria-hidden='true' className='mx-1.5'>
            ·
          </span>
          {children}
        </span>
      )}
    </span>
  );
}

export function Identity({
  children,
  connector,
}: {
  children?: ReactNode;
  connector: Connector;
}) {
  const host = connectorHost(connector);

  const off = connector.state.kind === 'off';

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
        <ConnectorStatus connector={connector}>{host}</ConnectorStatus>
      </span>
    </>
  );
}
