import { Card } from '@/components/ui/card';
import type { ToolDetails } from '@lab/server/schemas';
import { Plug } from 'lucide-react';

import { declined, namedTitle } from './format';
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
  details?.connector && <ConnectorCard connector={details.connector} />;

const connectorTitle = namedTitle(
  ({ details }: View) => details?.connector?.name,
  { named: (name) => `the “${name}” connector`, unnamed: 'a connector' }
);

export const connectorRenderers = {
  connector_add: {
    actions: manageConnectors,
    icon: Plug,
    preview: card,
    title: declined(
      connectorTitle('Adding a connector', 'Added'),
      'Didn’t add a connector'
    ),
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
  },
  connector_remove: {
    actions: manageConnectors,
    icon: Plug,
    preview: card,
    title: declined(
      connectorTitle('Removing a connector', 'Removed'),
      'Didn’t remove a connector'
    ),
  },
  connector_update: {
    actions: manageConnectors,
    icon: Plug,
    preview: card,
    title: declined(
      connectorTitle('Updating a connector', 'Updated'),
      'Didn’t turn on a connector'
    ),
  },
} satisfies Partial<ToolRenderers>;
