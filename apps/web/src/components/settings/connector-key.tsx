import { DialogForm } from '@/components/shared/dialog-form';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import {
  Field,
  FieldDescription,
  FieldError,
  FieldLabel,
} from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { fieldMessage } from '@/lib/data/client';
import {
  type Connector,
  changeConnectorKey,
  useConnectorsUpdate,
} from '@/lib/data/connectors';
import { focusOnMount } from '@/lib/focus';
import { type ReactNode, useState } from 'react';

const keyStatuses = [400];

export function KeyField({
  children,
  error,
  focus = false,
  onChange,
  placeholder,
  value,
}: {
  children: ReactNode;
  error?: string;
  focus?: boolean;
  onChange: (value: string) => void;
  placeholder: string;
  value: string;
}) {
  return (
    <Field>
      <FieldLabel htmlFor='connector-key'>API key</FieldLabel>
      <Input
        autoComplete='off'
        id='connector-key'
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
        ref={focus ? focusOnMount : undefined}
        type='password'
        value={value}
      />
      <FieldError>{error}</FieldError>
      <FieldDescription>{children}</FieldDescription>
    </Field>
  );
}

function KeyForm({
  connector: { id, name },
  onClose,
}: {
  connector: Connector;
  onClose: () => void;
}) {
  const [apiKey, setApiKey] = useState('');

  const change = useConnectorsUpdate(changeConnectorKey, {
    fieldStatuses: keyStatuses,
  });

  return (
    <DialogForm
      action={change.isPending ? 'Connecting…' : 'Save'}
      description={`Lab will use the new key for ${name} from now on.`}
      onCancel={onClose}
      onSubmit={() => change.mutate({ apiKey, id }, { onSuccess: onClose })}
      ready={Boolean(apiKey.trim()) && !change.isPending}
      title='Change API key'
    >
      <KeyField
        error={fieldMessage(change.error, keyStatuses)}
        onChange={setApiKey}
        placeholder={`Paste your ${name} API key`}
        value={apiKey}
      >
        Stored encrypted and only sent to {name}.
      </KeyField>
    </DialogForm>
  );
}

export function KeyDialog({
  connector,
  onOpenChange,
  open,
}: {
  connector: Connector;
  onOpenChange: (open: boolean) => void;
  open: boolean;
}) {
  return (
    <Dialog onOpenChange={onOpenChange} open={open}>
      <DialogContent className='sm:max-w-md'>
        {open && (
          <KeyForm connector={connector} onClose={() => onOpenChange(false)} />
        )}
      </DialogContent>
    </Dialog>
  );
}
