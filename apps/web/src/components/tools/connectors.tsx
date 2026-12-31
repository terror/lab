import { Card } from '@/components/ui/card';
import type { ToolDetails } from '@lab/protocol/details';
import { Plug } from 'lucide-react';

import { namedTitle } from './format';
import { SettingsLink } from './previews';
import type { ToolRenderers, TypedView } from './types';

type Connector = ToolDetails<'connector_list'>['connectors'][number];

type View = TypedView<
  'connector_add' | 'connector_remove' | 'connector_update'
>;

const manageConnectors = (
  <SettingsLink section='connectors'>Manage connectors</SettingsLink>
);

function ConnectorCard({
  connector: { host, name },
}: {
  connector: Connector;
}) {
  return (
    <Card className='gap-0.5 text-sm' variant='inset'>
      <span className='font-medium'>{name}</span>
      {host && <span className='truncate text-muted-foreground'>{host}</span>}
    </Card>
  );
}

const card = ({ details }: View) =>
  details && <ConnectorCard connector={details.connector} />;

const connectorTitle = namedTitle(
  ({ details }: View) => details?.connector.name,
  { named: (name) => `the “${name}” connector`, unnamed: 'a connector' }
);

export const connectorRenderers = {
  connector_add: {
    actions: manageConnectors,
    icon: Plug,
    preview: card,
    title: connectorTitle('Adding a connector', 'Added'),
    work: 'thinking',
  },
  connector_list: {
    icon: Plug,
    preview: ({ details }) =>
      details && details.connectors.length > 0 ? (
        <div className='flex flex-col gap-2'>
          {details.connectors.map((connector) => (
            <ConnectorCard key={connector.id} connector={connector} />
          ))}
        </div>
      ) : undefined,
    title: ({ active }) =>
      active ? 'Listing connectors' : 'Listed connectors',
    work: 'thinking',
  },
  connector_remove: {
    actions: manageConnectors,
    icon: Plug,
    preview: card,
    title: connectorTitle('Removing a connector', 'Removed'),
    work: 'thinking',
  },
  connector_update: {
    actions: manageConnectors,
    declined: 'Didn’t turn on a connector',
    icon: Plug,
    preview: card,
    title: connectorTitle('Updating a connector', 'Updated'),
    work: 'thinking',
  },
} satisfies Partial<ToolRenderers>;
