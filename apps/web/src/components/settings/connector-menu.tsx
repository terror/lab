import { ConfirmDialog } from '@/components/shared/confirm-dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { IconButton } from '@/components/ui/icon-button';
import {
  type Connector,
  deleteConnector,
  reconnectConnector,
  useConnectorsUpdate,
} from '@/lib/data/connectors';
import { Ellipsis } from 'lucide-react';
import { useState } from 'react';

import { KeyDialog } from './connector-key';

export function ConnectorMenu({
  connector,
  onDeleted,
}: {
  connector: Connector;
  onDeleted: () => void;
}) {
  const reconnect = useConnectorsUpdate(reconnectConnector);
  const remove = useConnectorsUpdate(deleteConnector, { onSaved: onDeleted });

  const [changingKey, setChangingKey] = useState(false);
  const [confirming, setConfirming] = useState(false);

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <IconButton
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
          <DropdownMenuSeparator />
          <DropdownMenuItem
            onSelect={() => setConfirming(true)}
            variant='destructive'
          >
            Delete
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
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
    </>
  );
}
