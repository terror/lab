import { ListStatus } from '@/components/shared/load-error';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { EmptyState } from '@/components/ui/empty-state';
import {
  connectorsQueryOptions,
  describeSignInError,
} from '@/lib/data/connectors';
import { useAddressError } from '@/lib/location';
import { useQuery } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import { useState } from 'react';

import { AddConnector, picking } from './add-connector';
import { ConnectorRow } from './connector-row';
import { SettingsHeader } from './settings-header';

export function Connectors() {
  const connectors = useQuery(connectorsQueryOptions);

  const [{ adding, open }, setDialog] = useState({
    adding: picking,
    open: false,
  });

  const onOpenChange = (next: boolean) =>
    setDialog((current) => ({ ...current, open: next }));

  useAddressError(describeSignInError);

  return (
    <>
      <SettingsHeader
        actions={
          <Button onClick={() => onOpenChange(true)} size='sm'>
            <Plus aria-hidden='true' />
            Add connector
          </Button>
        }
        description='Tools from other services.'
        section='connectors'
      />
      <ListStatus query={connectors} subject='connectors' />
      {connectors.data?.connectors.length === 0 && (
        <EmptyState
          description='Connect a service like Notion or Todoist to give Lab its tools.'
          title='No connectors yet'
        />
      )}
      <ul className='flex flex-col gap-0.5'>
        {connectors.data?.connectors.map((connector) => (
          <ConnectorRow key={connector.id} connector={connector} />
        ))}
      </ul>
      <Dialog onOpenChange={onOpenChange} open={open}>
        <DialogContent className='sm:max-w-lg'>
          {open && (
            <AddConnector
              adding={adding}
              connectors={connectors.data?.connectors ?? []}
              onAdded={(added) =>
                setDialog((current) =>
                  current.adding.fields === added
                    ? {
                        adding: picking,
                        open: current.open && current.adding.kind === 'pick',
                      }
                    : current
                )
              }
              onChange={(next) =>
                setDialog((current) => ({ ...current, adding: next }))
              }
              onClose={() => onOpenChange(false)}
            />
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
