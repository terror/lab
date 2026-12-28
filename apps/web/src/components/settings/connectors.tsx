import { LoadError } from '@/components/shared/load-error';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { EmptyState } from '@/components/ui/empty-state';
import { ListSkeleton } from '@/components/ui/list-row';
import { PageHeader } from '@/components/ui/page';
import { connectorsQueryOptions } from '@/lib/data/connectors';
import { useAddressError } from '@/lib/location';
import { useQuery } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import { useState } from 'react';

import { AddConnector, blankConnector } from './add-connector';
import { ConnectorRow } from './connector-row';

const signInErrors = new Map([
  [
    'expired',
    'Couldn’t sign in to the connector because the sign-in expired. Try again.',
  ],
  [
    'unexpected',
    'Couldn’t sign in to the connector because the answer came from an unexpected server. Try again.',
  ],
]);

function describeSignInError(error: string) {
  return (
    signInErrors.get(error) ?? 'Couldn’t sign in to the connector. Try again.'
  );
}

export function Connectors() {
  const connectors = useQuery(connectorsQueryOptions);

  const [adding, setAdding] = useState(false);
  const [fields, setFields] = useState(blankConnector);

  useAddressError(describeSignInError);

  return (
    <>
      <PageHeader
        actions={
          <Button onClick={() => setAdding(true)} size='sm'>
            <Plus aria-hidden='true' />
            Add connector
          </Button>
        }
        description='Tools from other services.'
        title='Connectors'
      />
      {connectors.isPending && <ListSkeleton />}
      {connectors.isLoadingError && (
        <LoadError onRetry={() => connectors.refetch()} subject='connectors' />
      )}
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
      <Dialog onOpenChange={setAdding} open={adding}>
        <DialogContent className='sm:max-w-lg'>
          {adding && (
            <AddConnector
              connectors={connectors.data?.connectors ?? []}
              fields={fields}
              onAdded={(added) =>
                setFields((current) =>
                  current === added ? blankConnector : current
                )
              }
              onChange={setFields}
              onClose={() => setAdding(false)}
            />
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
