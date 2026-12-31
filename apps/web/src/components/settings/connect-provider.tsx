import { DialogForm } from '@/components/shared/dialog-form';
import { ProviderLogo } from '@/components/shared/provider-logo';
import { Button } from '@/components/ui/button';
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from '@/components/ui/command';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
  FieldTitle,
} from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { fieldMessage } from '@/lib/data/client';
import {
  type Provider,
  connectProvider,
  useProviderUpdate,
} from '@/lib/data/providers';
import { withinSentence } from '@/lib/format';
import { useState } from 'react';

const fieldStatuses = [400];

function kindGroups(providers: readonly Provider[]) {
  return [
    ...new Map(
      providers.map(({ kind, kindLabel }) => [kind, { kind, label: kindLabel }])
    ).values(),
  ];
}

function placeholder(
  { label, optional, placeholder: example, secret }: Provider['fields'][number],
  name: string
) {
  if (optional) {
    return 'Optional';
  }

  return (
    example ??
    (secret ? `Paste your ${name} ${withinSentence(label)}` : undefined)
  );
}

export function ProviderField({
  field,
  name,
  onChange,
  values,
}: {
  field: Provider['fields'][number];
  name: string;
  onChange: (id: string, value: string) => void;
  values: Record<string, string>;
}) {
  const { id, label, secret } = field;

  return (
    <Field>
      <FieldLabel htmlFor={`field-${id}`}>{label}</FieldLabel>
      <Input
        autoComplete='off'
        data-1p-ignore={!secret}
        id={`field-${id}`}
        onChange={(event) => onChange(id, event.target.value)}
        placeholder={placeholder(field, name)}
        type={secret ? 'password' : 'text'}
        value={values[id] ?? ''}
      />
    </Field>
  );
}

function ProviderFields({
  error,
  onChange,
  provider,
  values,
}: {
  error: string | undefined;
  onChange: (id: string, value: string) => void;
  provider: Provider;
  values: Record<string, string>;
}) {
  return (
    <>
      {provider.fields.map((field) => (
        <ProviderField
          key={field.id}
          field={field}
          name={provider.name}
          onChange={onChange}
          values={values}
        />
      ))}
      <FieldError>{error}</FieldError>
      <FieldDescription>
        {provider.about ?? 'Stored encrypted and only used by this server.'}
      </FieldDescription>
    </>
  );
}

function ProviderPicker({
  editing,
  onChange,
  pending,
  provider,
  providers,
}: {
  editing: boolean;
  onChange: (id: string | undefined) => void;
  pending: boolean;
  provider: Provider | undefined;
  providers: Provider[];
}) {
  if (provider) {
    return (
      <Field>
        <FieldTitle>Provider</FieldTitle>
        <div className='flex items-center gap-3'>
          <ProviderLogo id={provider.id} name={provider.name} />
          <span className='flex-1 truncate text-sm font-medium'>
            {provider.name}
          </span>
          {!editing && (
            <Button
              disabled={pending}
              onClick={() => onChange(undefined)}
              size='sm'
              type='button'
              variant='quiet'
            >
              Change
            </Button>
          )}
        </div>
      </Field>
    );
  }

  return (
    <Command className='border p-0'>
      <CommandInput
        aria-label='Search providers'
        placeholder='Search providers'
      />
      <CommandList className='max-h-64'>
        <CommandEmpty>No matches</CommandEmpty>
        {kindGroups(providers).map(({ kind, label }) => (
          <CommandGroup key={kind} heading={label}>
            {providers
              .filter((candidate) => candidate.kind === kind)
              .map(({ configured, id, name }) => (
                <CommandItem
                  key={id}
                  onSelect={() => onChange(id)}
                  value={name}
                >
                  <ProviderLogo id={id} name={name} size='sm' />
                  <span className='flex-1 truncate'>{name}</span>
                  {configured && (
                    <span className='text-xs text-muted-foreground'>
                      Connected
                    </span>
                  )}
                </CommandItem>
              ))}
          </CommandGroup>
        ))}
      </CommandList>
    </Command>
  );
}

export function useProviderForm(
  provider: Provider | undefined,
  { onSaved, onlyNew }: { onSaved?: (id: string) => void; onlyNew?: true } = {}
) {
  const [changed, setChanged] = useState<Record<string, string>>({});

  const values = {
    ...Object.fromEntries(
      (provider?.fields ?? []).flatMap(({ id, value }) =>
        value ? [[id, value]] : []
      )
    ),
    ...changed,
  };

  const connect = useProviderUpdate(async ({ id }: Provider) => {
    const { apiKey, ...settings } = values;

    await connectProvider(id, {
      method: 'api_key',
      onlyNew,
      ...(apiKey?.trim() && { apiKey }),
      ...(Object.keys(settings).length > 0 && { settings }),
    });

    onSaved?.(id);
  }, fieldStatuses);

  return {
    change: (id: string, value: string) =>
      setChanged((current) => ({ ...current, [id]: value })),
    clear: () => {
      setChanged({});
      connect.reset();
    },
    connect,
    error: fieldMessage(connect.error, fieldStatuses),
    ready:
      provider !== undefined &&
      !provider.fields.some(
        ({ id, optional }) => !optional && !values[id]?.trim()
      ) &&
      !connect.isPending,
    values,
  };
}

export function ConnectDialog({
  initial,
  onOpenChange,
  providers,
}: {
  initial: string | undefined;
  onOpenChange: (open: boolean) => void;
  providers: Provider[];
}) {
  const [selected, setSelected] = useState(initial);

  const provider = providers.find(({ id }) => id === selected);

  const { change, clear, connect, error, ready, values } =
    useProviderForm(provider);

  const onSubmit = () => {
    if (provider) {
      connect.mutate(provider, { onSuccess: () => onOpenChange(false) });
    }
  };

  return (
    <Dialog onOpenChange={onOpenChange} open>
      <DialogContent className='sm:max-w-md'>
        <DialogForm
          action={initial ? 'Save' : 'Add'}
          description='Lab uses the providers you connect for models, web search, maps, dictation, and its computer.'
          onCancel={() => onOpenChange(false)}
          onSubmit={onSubmit}
          ready={ready}
          title={initial ? `Edit ${provider?.name}` : 'Add provider'}
        >
          <FieldGroup>
            <ProviderPicker
              editing={initial !== undefined}
              onChange={(id) => {
                setSelected(id);
                clear();
              }}
              pending={connect.isPending}
              provider={provider}
              providers={providers}
            />
            {provider && (
              <ProviderFields
                error={error}
                onChange={change}
                provider={provider}
                values={values}
              />
            )}
          </FieldGroup>
        </DialogForm>
      </DialogContent>
    </Dialog>
  );
}
