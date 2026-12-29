import { ConnectorLogo } from '@/components/shared/connector-logo';
import { LoadError } from '@/components/shared/load-error';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { ListSkeleton } from '@/components/ui/list-row';
import { describeAccess } from '@/lib/data/connector-tools';
import { type Connector, connectorsQueryOptions } from '@/lib/data/connectors';
import { useQuery } from '@tanstack/react-query';
import {
  Link,
  useLocation,
  useNavigate,
  useRouter,
} from '@tanstack/react-router';
import { ChevronLeft } from 'lucide-react';
import type { MouseEvent } from 'react';

import { ConnectorStatus, connectorHost } from './connector-identity';
import { ConnectorMenu } from './connector-menu';
import { Remedy } from './connector-remedy';
import { ConnectorSwitch } from './connector-switch';
import { ConnectorTools } from './connector-tools';

const list = {
  replace: true,
  search: { section: 'connectors' },
  state: true,
  to: '/settings',
} as const;

function Access({ connector }: { connector: Connector }) {
  if (connector.status === 'off') {
    return `Turn on ${connector.name} to use its tools.`;
  }

  return connector.status === 'connected' && describeAccess(connector);
}

function Details({
  connector,
  onDeleted,
}: {
  connector: Connector;
  onDeleted: () => void;
}) {
  return (
    <>
      <div className='flex flex-col gap-4'>
        <div className='flex items-center gap-3'>
          <ConnectorLogo host={connectorHost(connector)} />
          <div className='flex min-w-0 flex-1 flex-col'>
            <h1 className='text-2xl font-semibold tracking-tight wrap-anywhere'>
              {connector.name}
            </h1>
            <ConnectorStatus connector={connector} />
          </div>
          <div className='flex items-center gap-3 pointer-coarse:gap-5'>
            <ConnectorMenu connector={connector} onDeleted={onDeleted} />
            <ConnectorSwitch connector={connector} />
          </div>
        </div>
        <p
          aria-live='polite'
          className='text-sm text-pretty text-muted-foreground empty:hidden'
        >
          <Access connector={connector} />
        </p>
        <Remedy className='self-start' connector={connector} />
      </div>
      {connector.tools.length > 0 && <ConnectorTools connector={connector} />}
    </>
  );
}

export function useBackToConnectors() {
  const navigate = useNavigate();
  const router = useRouter();

  const opened = useLocation({ select: ({ state }) => state.opened });

  return () => (opened ? router.history.back() : void navigate(list));
}

export function BackToConnectors({ className }: { className: string }) {
  const router = useRouter();

  const opened = useLocation({ select: ({ state }) => state.opened });

  return (
    <Button asChild className={className} size='sm' variant='quiet'>
      <Link
        {...list}
        onClick={(event: MouseEvent) => {
          if (opened) {
            event.preventDefault();
            router.history.back();
          }
        }}
      >
        <ChevronLeft aria-hidden='true' />
        Connectors
      </Link>
    </Button>
  );
}

export function ConnectorPage({ id }: { id: number }) {
  const connectors = useQuery(connectorsQueryOptions);

  const navigate = useNavigate();
  const router = useRouter();

  const opened = useLocation({ select: ({ state }) => state.opened });

  const connector = connectors.data?.connectors.find((each) => each.id === id);

  const goBack = () => {
    if (opened) {
      router.history.back();
    } else {
      void navigate(list);
    }
  };

  return (
    <>
      <BackToConnectors className='-mb-4 -ml-2 hidden self-start @2xl:inline-flex' />
      {connectors.isPending && <ListSkeleton />}
      {connectors.isLoadingError && (
        <LoadError
          onRetry={() => connectors.refetch()}
          subject='the connector'
        />
      )}
      {connectors.data && !connector && (
        <EmptyState
          description='It may have been deleted.'
          title='Connector not found'
        />
      )}
      {connector && <Details connector={connector} onDeleted={goBack} />}
    </>
  );
}
