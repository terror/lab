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
  FieldGroup,
  FieldLabel,
  FieldTitle,
} from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import {
  type Provider,
  connectProvider,
  useProviderUpdate,
} from '@/lib/data/providers';
import { withinSentence } from '@/lib/format';
import { useState } from 'react';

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

function ProviderFields({
  onChange,
  provider,
  values,
}: {
  onChange: (id: string, value: string) => void;
  provider: Provider;
  values: Record<string, string>;
}) {
  return (
    <>
      {provider.fields.map((field) => {
        const { id, label, secret } = field;

        return (
          <Field key={id}>
            <FieldLabel htmlFor={`field-${id}`}>{label}</FieldLabel>
            <Input
              autoComplete='off'
              data-1p-ignore={!secret}
              id={`field-${id}`}
              onChange={(event) => onChange(id, event.target.value)}
              placeholder={placeholder(field, provider.name)}
              type={secret ? 'password' : 'text'}
              value={values[id] ?? ''}
            />
          </Field>
        );
      })}
      <FieldDescription>
        {provider.about ?? 'Stored encrypted and only used by this server.'}
      </FieldDescription>
    </>
  );
}

function ProviderPicker({
  editing,
  onChange,
  provider,
  providers,
}: {
  editing: boolean;
  onChange: (id: string | undefined) => void;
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
  const [changed, setChanged] = useState<Record<string, string>>({});

  const provider = providers.find(({ id }) => id === selected);

  const values = {
    ...Object.fromEntries(
      (provider?.fields ?? []).flatMap(({ id, value }) =>
        value ? [[id, value]] : []
      )
    ),
    ...changed,
  };

  const connect = useProviderUpdate(({ id }: Provider) => {
    const { apiKey, ...settings } = values;

    return connectProvider(id, {
      method: 'api_key',
      ...(apiKey?.trim() && { apiKey }),
      ...(Object.keys(settings).length > 0 && { settings }),
    });
  });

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
          ready={
            provider !== undefined &&
            !provider.fields.some(
              ({ id, optional }) => !optional && !values[id]?.trim()
            ) &&
            !connect.isPending
          }
          title={initial ? `Edit ${provider?.name}` : 'Add provider'}
        >
          <FieldGroup>
            <ProviderPicker
              editing={initial !== undefined}
              onChange={(id) => {
                setSelected(id);
                setChanged({});
              }}
              provider={provider}
              providers={providers}
            />
            {provider && (
              <ProviderFields
                onChange={(id, value) =>
                  setChanged((current) => ({ ...current, [id]: value }))
                }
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
