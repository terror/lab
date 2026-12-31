import {
  ProviderField,
  useProviderForm,
} from '@/components/settings/connect-provider';
import { ListStatus } from '@/components/shared/load-error';
import { ProviderLogo } from '@/components/shared/provider-logo';
import { Button } from '@/components/ui/button';
import { FieldDescription, FieldError } from '@/components/ui/field';
import { type Provider, providersQueryOptions } from '@/lib/data/providers';
import { LOCAL } from '@lab/protocol/local';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, KeyRound, SlidersHorizontal, Wallet } from 'lucide-react';
import { type SubmitEvent, useEffect, useRef } from 'react';

import { Continue, Facts, PanelCard, Step } from './shell';

const about = new Map([
  ['anthropic', 'Claude models'],
  ['openai', 'GPT models'],
  ['openrouter', 'Many models with one key'],
  [LOCAL, 'Ollama and similar servers'],
]);

const facts = [
  {
    icon: Wallet,
    text: 'People you invite use it too. Each starts with a monthly limit, which you can change.',
    title: 'You pay the provider',
  },
  {
    icon: KeyRound,
    text: 'Lab encrypts a key before saving it.',
    title: 'Keys are encrypted',
  },
  {
    icon: SlidersHorizontal,
    text: 'Web search, maps, dictation, and a computer are in Settings → Providers.',
    title: 'The rest can wait',
  },
];

type Editing = {
  editing: string | undefined;
  onEdit: (id: string | undefined) => void;
};

function offered(providers: readonly Provider[]) {
  const models = providers.filter(({ kind }) => kind === 'model');

  return [
    ...[...about.keys()].flatMap(
      (id) => models.find((one) => one.id === id) ?? []
    ),
    ...models.filter(({ configured, id }) => configured && !about.has(id)),
  ];
}

function focusFirstField(form: HTMLFormElement | null) {
  form?.querySelector('input')?.focus();
}

function ProviderForm({ provider }: { provider: Provider }) {
  const queryClient = useQueryClient();

  const { queryKey } = providersQueryOptions;

  const { change, connect, error, ready, values } = useProviderForm(provider, {
    onSaved: (id) =>
      queryClient.setQueryData(queryKey, (current) =>
        current?.map((one) =>
          one.id === id ? { ...one, configured: true } : one
        )
      ),
    onlyNew: true,
  });

  const submit = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();

    connect.mutate(provider, {
      onError: () => void queryClient.invalidateQueries({ queryKey }),
    });
  };

  const fields = provider.fields.map((field) => (
    <ProviderField
      key={field.id}
      field={field}
      name={provider.name}
      onChange={change}
      values={values}
    />
  ));

  return (
    <form
      ref={focusFirstField}
      aria-label={`Connect ${provider.name}`}
      className='flex flex-col gap-4 lg:pl-12'
      onSubmit={submit}
    >
      {provider.about && <FieldDescription>{provider.about}</FieldDescription>}
      {fields.slice(0, -1)}
      <div className='flex items-end gap-2'>
        {fields.at(-1)}
        <Button disabled={!ready} type='submit'>
          Save
        </Button>
      </div>
      <FieldError>{error}</FieldError>
    </form>
  );
}

function ProviderRow({
  editing,
  onEdit,
  provider,
}: {
  editing: boolean;
  onEdit: (id: string | undefined) => void;
  provider: Provider;
}) {
  const status = useRef<HTMLOutputElement>(null);

  const { configured, id, kindLabel, name } = provider;

  const saved = editing && configured;

  useEffect(() => {
    if (saved) {
      status.current?.focus();
      onEdit(undefined);
    }
  }, [onEdit, saved]);

  return (
    <li className='flex flex-col gap-3 rounded-xl px-2 py-2 lg:px-2.5'>
      <div className='flex min-h-11 items-center gap-3'>
        <ProviderLogo id={id} name={name} />
        <div className='flex min-w-0 flex-1 flex-col'>
          <span className='text-sm font-medium'>{name}</span>
          <span className='text-xs/4.5 text-muted-foreground'>
            {about.get(id) ?? kindLabel}
          </span>
        </div>
        <div className='shrink-0'>
          <output ref={status} className='text-sm outline-none' tabIndex={-1}>
            {configured && (
              <span className='flex items-center gap-1.5 px-2 font-medium text-presence-online'>
                <Check aria-hidden='true' className='size-4' />
                Connected
              </span>
            )}
          </output>
          {!configured && !editing && (
            <Button
              aria-label={`Connect ${name}`}
              className='h-9 px-3.25 max-lg:h-11'
              onClick={() => onEdit(id)}
              variant='outline'
            >
              Connect
            </Button>
          )}
        </div>
      </div>
      {editing && !configured && <ProviderForm provider={provider} />}
    </li>
  );
}

function ModelProviders({ editing, onEdit }: Editing) {
  const providers = useQuery(providersQueryOptions);

  return (
    <PanelCard className='p-1 lg:p-2.5'>
      <ListStatus query={providers} subject='providers' />
      {providers.data && (
        <ul className='flex flex-col'>
          {offered(providers.data).map((provider) => (
            <ProviderRow
              key={provider.id}
              editing={editing === provider.id}
              onEdit={onEdit}
              provider={provider}
            />
          ))}
        </ul>
      )}
    </PanelCard>
  );
}

export function Setup({
  editing,
  onContinue,
  onEdit,
  ready,
}: Editing & {
  onContinue: () => void;
  ready: boolean;
}) {
  return (
    <Step
      actions={
        <Continue disabled={!ready} onClick={onContinue}>
          {ready ? 'Continue' : 'Connect one to continue'}
        </Continue>
      }
      lead='Lab needs a model before it can answer. Connect a provider, or use models on a computer Lab can reach.'
      panel={<ModelProviders editing={editing} onEdit={onEdit} />}
      panelFirst
      title='Set up Lab'
    >
      <Facts facts={facts} />
    </Step>
  );
}
