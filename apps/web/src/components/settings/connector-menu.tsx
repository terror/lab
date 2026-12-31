import { ConfirmDialog } from '@/components/shared/confirm-dialog';
import { Options } from '@/components/shared/options';
import {
  DropdownMenuItem,
  DropdownMenuSeparator,
} from '@/components/ui/dropdown-menu';
import {
  type Connector,
  deleteConnector,
  reconnectConnector,
  useConnectorsUpdate,
} from '@/lib/data/connectors';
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

  const [open, setOpen] = useState<'delete' | 'key'>();

  const onClose = () => setOpen(undefined);

  return (
    <>
      <Options name={connector.name}>
        <DropdownMenuItem
          disabled={!connector.enabled}
          onSelect={() => reconnect.mutate(connector.id)}
        >
          Reconnect
        </DropdownMenuItem>
        {connector.hasKey && (
          <DropdownMenuItem onSelect={() => setOpen('key')}>
            Change API key
          </DropdownMenuItem>
        )}
        <DropdownMenuSeparator />
        <DropdownMenuItem
          onSelect={() => setOpen('delete')}
          variant='destructive'
        >
          Delete
        </DropdownMenuItem>
      </Options>
      <ConfirmDialog
        action='Delete'
        description={`Lab will disconnect from ${connector.name} and forget its ${connector.hasKey ? 'API key' : 'sign-in'}. This can’t be undone.`}
        onConfirm={() => remove.mutate(connector.id)}
        onOpenChange={onClose}
        open={open === 'delete'}
        title={`Delete ${connector.name}?`}
      />
      <KeyDialog
        connector={connector}
        onOpenChange={onClose}
        open={open === 'key'}
      />
    </>
  );
}
