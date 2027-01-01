import { ConnectorLogo } from '@/components/shared/connector-logo';
import { ListStatus } from '@/components/shared/load-error';
import { Button } from '@/components/ui/button';
import {
  type Connector,
  connectorServicesQueryOptions,
  connectorsQueryOptions,
  createConnector,
  openSignIn,
  reconnectConnector,
  setConnectorEnabled,
  useConnectorsUpdate,
} from '@/lib/data/connectors';
import { cn } from '@/lib/utils';
import { connectorServices } from '@lab/protocol/connectors';
import { useQuery } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { Check } from 'lucide-react';
import { useEffect, useState } from 'react';

import { PanelCard } from './shell';

const SHOWN = 4;

const LEAVING_MS = 15_000;

const offered = [
  connectorServices.gmail,
  connectorServices.googleCalendar,
  connectorServices.googleDrive,
  connectorServices.todoist,
  connectorServices.notion,
  connectorServices.github,
  connectorServices.linear,
  connectorServices.airtable,
];

type Service = (typeof offered)[number];

type Request = { connector: Connector | undefined; service: Service };

async function connect({ connector, service: { name, url } }: Request) {
  if (!connector) {
    return createConnector({ name, url });
  }

  return connector.state.kind === 'off'
    ? setConnectorEnabled({ enabled: true, id: connector.id })
    : reconnectConnector(connector.id);
}

function useLeaving() {
  const [leaving, setLeaving] = useState(false);

  useEffect(() => {
    if (!leaving) {
      return undefined;
    }

    const stay = () => setLeaving(false);

    const timer = window.setTimeout(stay, LEAVING_MS);

    window.addEventListener('pageshow', stay);

    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('pageshow', stay);
    };
  }, [leaving]);

  const signIn = (id: number) => {
    setLeaving(true);
    openSignIn(id, 'welcome');
  };

  return [leaving, signIn] as const;
}

function focusOnOpen(button: HTMLButtonElement | null) {
  button?.focus();
}

function ServiceRow({
  connector,
  focus,
  service,
}: Request & { focus: boolean }) {
  const [leaving, signIn] = useLeaving();

  const navigate = useNavigate();

  const update = useConnectorsUpdate(connect);

  const { kind } = connector?.state ?? {};

  const failed =
    connector?.state.kind === 'error' ? connector.state.message : undefined;

  const connected = kind === 'connected';

  const busy = leaving || update.isPending || kind === 'connecting';

  const authorize = ({ hasKey, id }: Connector) => {
    if (hasKey) {
      void navigate({
        search: { connector: id, section: 'connectors' },
        to: '/settings',
      });
    } else {
      signIn(id);
    }
  };

  const onConnect = () => {
    if (connector && kind === 'unauthorized') {
      authorize(connector);
      return;
    }

    update.mutate(
      { connector, service },
      {
        onSuccess: ({ connectors }) => {
          const added = connectors.find(({ url }) => url === service.url);

          if (added?.state.kind === 'unauthorized') {
            authorize(added);
          }
        },
      }
    );
  };

  return (
    <li className='flex min-h-15 items-center gap-3 rounded-xl px-2 py-2 lg:px-2.5'>
      <ConnectorLogo host={new URL(service.url).host} />
      <div className='flex min-w-0 flex-1 flex-col'>
        <span className='text-sm font-medium'>{service.name}</span>
        <span
          className={cn(
            'text-xs/4.5 text-muted-foreground',
            failed && 'text-destructive'
          )}
        >
          {failed ?? service.about}
        </span>
      </div>
      <div className='shrink-0'>
        <output className='text-sm'>
          {busy && (
            <span className='px-2 text-muted-foreground'>Connecting…</span>
          )}
          {connected && !busy && (
            <span className='flex items-center gap-1.5 px-2 font-medium text-presence-online'>
              <Check aria-hidden='true' className='size-4' />
              Connected
            </span>
          )}
        </output>
        {!connected && !busy && (
          <Button
            aria-label={`Connect ${service.name}`}
            ref={focus ? focusOnOpen : undefined}
            className='h-9 px-3.25 max-lg:h-11'
            onClick={onConnect}
            variant='outline'
          >
            Connect
          </Button>
        )}
      </div>
    </li>
  );
}

export function Services() {
  const connectors = useQuery(connectorsQueryOptions);
  const configured = useQuery(connectorServicesQueryOptions);
  const [expanded, setExpanded] = useState(false);

  const available = offered.filter(
    ({ access, url }) =>
      access !== 'client' ||
      configured.data?.services.some((service) => service.url === url)
  );

  const shown = expanded ? available : available.slice(0, SHOWN);

  return (
    <PanelCard className='p-1 lg:p-2.5'>
      <ListStatus query={connectors} subject='connectors' />
      {connectors.data && (
        <ul className='flex flex-col'>
          {shown.map((service, index) => (
            <ServiceRow
              key={service.url}
              connector={connectors.data.connectors.find(
                ({ url }) => url === service.url
              )}
              focus={expanded && index === SHOWN}
              service={service}
            />
          ))}
        </ul>
      )}
      {connectors.data && shown.length < available.length && (
        <Button
          className='-mt-2 h-11 self-center px-3.5'
          onClick={() => setExpanded(true)}
          variant='quiet'
        >
          Show more
        </Button>
      )}
    </PanelCard>
  );
}
