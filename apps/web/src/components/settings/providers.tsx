import { ConfirmDialog } from '@/components/shared/confirm-dialog';
import { ListStatus } from '@/components/shared/load-error';
import { Options } from '@/components/shared/options';
import { ProviderLogo } from '@/components/shared/provider-logo';
import { Button } from '@/components/ui/button';
import { DropdownMenuItem } from '@/components/ui/dropdown-menu';
import { EmptyState } from '@/components/ui/empty-state';
import { ListRow } from '@/components/ui/list-row';
import {
  type Provider,
  providersQueryOptions,
  removeProviderKey,
  useProviderUpdate,
} from '@/lib/data/providers';
import { withinSentence } from '@/lib/format';
import { LOCAL } from '@lab/protocol/local';
import { useQuery } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import { useState } from 'react';

import { ConnectDialog } from './connect-provider';
import { LocalModels } from './local-models';
import { SettingsHeader } from './settings-header';

const list = new Intl.ListFormat('en');

function deletion({ fields, name }: Provider) {
  if (fields.length === 0) {
    return `Lab will stop using ${name}. You can add it again later.`;
  }

  const saved = list.format(fields.map(({ label }) => withinSentence(label)));

  return `Lab will delete the saved ${saved} for ${name}. This can’t be undone.`;
}

function ConnectedProvider({
  onEdit,
  provider,
}: {
  onEdit: () => void;
  provider: Provider;
}) {
  const [confirming, setConfirming] = useState(false);
  const [testing, setTesting] = useState(false);

  const remove = useProviderUpdate(() => removeProviderKey(provider.id));

  return (
    <ListRow
      actions={
        <>
          {provider.id === LOCAL && (
            <Button onClick={() => setTesting(true)} size='sm' variant='quiet'>
              Test
            </Button>
          )}
          {testing && <LocalModels onClose={() => setTesting(false)} />}
          {provider.fields.length > 0 && (
            <Button
              aria-label={`Edit ${provider.name}`}
              onClick={onEdit}
              size='sm'
              variant='quiet'
            >
              Edit
            </Button>
          )}
          <Options name={provider.name}>
            <DropdownMenuItem
              disabled={remove.isPending}
              onSelect={() => setConfirming(true)}
              variant='destructive'
            >
              Delete
            </DropdownMenuItem>
          </Options>
          <ConfirmDialog
            action='Delete'
            description={deletion(provider)}
            onConfirm={() => remove.mutate()}
            onOpenChange={setConfirming}
            open={confirming}
            title={`Delete ${provider.name}?`}
          />
        </>
      }
    >
      <ProviderLogo id={provider.id} name={provider.name} />
      <span className='flex min-w-0 flex-col'>
        <span className='truncate font-medium'>{provider.name}</span>
        <span className='truncate text-muted-foreground'>
          {provider.fields.map(({ label }) => label).join(', ') ||
            provider.kindLabel}
        </span>
      </span>
    </ListRow>
  );
}

export function Providers() {
  const providers = useQuery(providersQueryOptions);
  const [dialog, setDialog] = useState<{ initial?: string }>();

  const all = providers.data ?? [];
  const connected = all.filter(({ configured }) => configured);

  const open = (initial?: string) => setDialog({ initial });

  return (
    <>
      <SettingsHeader
        actions={
          <Button onClick={() => open()} size='sm'>
            <Plus aria-hidden='true' />
            Add provider
          </Button>
        }
        description='Model, search, and computer services.'
        section='providers'
      />
      <ListStatus query={providers} subject='providers' />
      {providers.isSuccess && connected.length === 0 && (
        <EmptyState
          description='Lab needs a model provider before it can answer.'
          title='No providers yet'
        />
      )}
      <ul className='flex flex-col gap-0.5'>
        {connected.map((provider) => (
          <ConnectedProvider
            key={provider.id}
            onEdit={() => open(provider.id)}
            provider={provider}
          />
        ))}
      </ul>
      {dialog && (
        <ConnectDialog
          initial={dialog.initial}
          onOpenChange={() => setDialog(undefined)}
          providers={all}
        />
      )}
    </>
  );
}
