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
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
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
import { type SubmitEvent, useState } from 'react';

function kindGroups(providers: readonly Provider[]) {
  return [
    ...new Map(
      providers.map(({ kind, kindLabel }) => [kind, { kind, label: kindLabel }])
    ).values(),
  ];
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
      {provider.fields.map(({ id, label, secret }) => (
        <Field key={id}>
          <FieldLabel htmlFor={`field-${id}`}>{label}</FieldLabel>
          <Input
            autoComplete='off'
            data-1p-ignore={!secret}
            id={`field-${id}`}
            onChange={(event) => onChange(id, event.target.value)}
            placeholder={
              secret
                ? `Paste your ${provider.name} ${withinSentence(label)}`
                : undefined
            }
            type={secret ? 'password' : 'text'}
            value={values[id] ?? ''}
          />
        </Field>
      ))}
      <FieldDescription>
        Stored encrypted and only used by this server.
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
  const [values, setValues] = useState<Record<string, string>>({});

  const provider = providers.find(({ id }) => id === selected);

  const connect = useProviderUpdate(() => {
    const { apiKey = '', ...settings } = values;

    return connectProvider(provider?.id ?? '', {
      apiKey,
      method: 'api_key',
      ...(Object.keys(settings).length > 0 && { settings }),
    });
  });

  const onSubmit = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    connect.mutate(undefined, { onSuccess: () => onOpenChange(false) });
  };

  return (
    <Dialog onOpenChange={onOpenChange} open>
      <DialogContent className='sm:max-w-md'>
        <form className='flex flex-col gap-6' onSubmit={onSubmit}>
          <DialogHeader>
            <DialogTitle>
              {initial ? `Edit ${provider?.name}` : 'Add provider'}
            </DialogTitle>
            <DialogDescription>
              Lab uses the providers you connect for models, web search, and its
              computer.
            </DialogDescription>
          </DialogHeader>
          <FieldGroup>
            <ProviderPicker
              editing={initial !== undefined}
              onChange={(id) => {
                setSelected(id);
                setValues({});
              }}
              provider={provider}
              providers={providers}
            />
            {provider && (
              <ProviderFields
                onChange={(id, value) =>
                  setValues((current) => ({ ...current, [id]: value }))
                }
                provider={provider}
                values={values}
              />
            )}
          </FieldGroup>
          <DialogFooter>
            <Button
              onClick={() => onOpenChange(false)}
              type='button'
              variant='ghost'
            >
              Cancel
            </Button>
            <Button
              disabled={
                !provider ||
                provider.fields.some(({ id }) => !values[id]?.trim()) ||
                connect.isPending
              }
              type='submit'
            >
              {initial ? 'Save' : 'Add'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
