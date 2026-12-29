import { ConnectorLogo } from '@/components/shared/connector-logo';
import { Dot } from '@/components/ui/dot';
import { countChoices } from '@/lib/data/connector-tools';
import type { Connector } from '@/lib/data/connectors';
import { plural } from '@/lib/format';
import { cn } from '@/lib/utils';
import type { ComponentProps, ReactNode } from 'react';

const statuses: Record<
  Connector['status'],
  {
    label: (connector: Connector) => string;
    tone: ComponentProps<typeof Dot>['tone'];
  }
> = {
  connected: {
    label: ({ tools }) => {
      const { off } = countChoices(tools);

      const total = plural(tools.length, 'tool');

      return off > 0 ? `${tools.length - off} of ${total}` : total;
    },
    tone: 'on',
  },
  connecting: { label: () => 'Connecting…', tone: 'live' },
  error: { label: ({ error }) => error ?? 'Couldn’t connect', tone: 'failed' },
  off: { label: () => 'Off', tone: 'off' },
  unauthorized: {
    label: ({ hasKey }) =>
      hasKey ? 'This API key doesn’t work' : 'Sign in to use this connector',
    tone: 'attention',
  },
};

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
  const { label, tone } = statuses[connector.status];

  const blocked =
    connector.status === 'error' || connector.status === 'unauthorized';

  return (
    <span className='flex min-w-0 items-baseline text-sm text-muted-foreground sm:items-center'>
      <Dot className='mr-2' tone={tone} />
      <span
        className={cn(
          blocked ? 'max-sm:line-clamp-2 sm:truncate' : 'shrink-0',
          connector.status === 'error' && 'text-destructive'
        )}
      >
        {label(connector)}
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
        <ConnectorStatus connector={connector}>{host}</ConnectorStatus>
      </span>
    </>
  );
}
