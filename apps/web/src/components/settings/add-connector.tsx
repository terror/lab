import { ConnectorLogo } from '@/components/shared/connector-logo';
import { Button } from '@/components/ui/button';
import {
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  Field,
  FieldError,
  FieldGroup,
  FieldLabel,
} from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { fieldMessage } from '@/lib/data/client';
import {
  type Connector,
  type ConnectorFields,
  createConnector,
  openSignIn,
  useConnectorsUpdate,
} from '@/lib/data/connectors';
import { CONNECTOR_NAME_LENGTH } from '@lab/protocol/lengths';
import { type SubmitEvent, useState } from 'react';

const services = [
  {
    about: 'Pages and databases',
    name: 'Notion',
    url: 'https://mcp.notion.com/mcp',
  },
  {
    about: 'Tasks and projects',
    name: 'Todoist',
    url: 'https://ai.todoist.net/mcp',
  },
  {
    about: 'Issues and projects',
    name: 'Linear',
    url: 'https://mcp.linear.app/mcp',
  },
  {
    about: 'Bases and records',
    name: 'Airtable',
    url: 'https://mcp.airtable.com/mcp',
  },
  {
    about: 'Errors and alerts',
    name: 'Sentry',
    url: 'https://mcp.sentry.dev/mcp',
  },
  {
    about: 'Deployments and logs',
    name: 'Vercel',
    url: 'https://mcp.vercel.com/',
  },
  {
    about: 'Sites, storage and DNS',
    name: 'Cloudflare',
    url: 'https://mcp.cloudflare.com/mcp',
  },
  {
    about: 'Services and logs',
    name: 'Railway',
    url: 'https://mcp.railway.com',
  },
];

const nameStatuses = [409];

const urlStatuses = [400];

export const blankConnector: ConnectorFields = { name: '', url: '' };

function ByUrl({
  fields,
  onAdded,
  onBack,
  onChange,
  onClose,
}: {
  fields: ConnectorFields;
  onAdded: (fields: ConnectorFields) => void;
  onBack: () => void;
  onChange: (fields: ConnectorFields) => void;
  onClose: () => void;
}) {
  const create = useConnectorsUpdate(createConnector, {
    fieldStatuses: [...nameStatuses, ...urlStatuses],
    onSaved: onAdded,
  });

  const edit = (key: keyof ConnectorFields) => (value: string) =>
    onChange({ ...fields, [key]: value });

  const onSubmit = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    create.mutate(fields, { onSuccess: onClose });
  };

  return (
    <form
      aria-label='Connector'
      className='flex flex-col gap-6'
      onSubmit={onSubmit}
    >
      <DialogHeader>
        <DialogTitle>Add by URL</DialogTitle>
        <DialogDescription>
          Connect a remote MCP server by its URL. If it needs you to sign in,
          Lab will ask after you add it.
        </DialogDescription>
      </DialogHeader>
      <FieldGroup>
        <Field>
          <FieldLabel htmlFor='connector-name'>Name</FieldLabel>
          <Input
            autoComplete='off'
            data-1p-ignore
            id='connector-name'
            maxLength={CONNECTOR_NAME_LENGTH}
            onChange={(event) => edit('name')(event.target.value)}
            value={fields.name}
          />
          <FieldError>{fieldMessage(create.error, nameStatuses)}</FieldError>
        </Field>
        <Field>
          <FieldLabel htmlFor='connector-url'>URL</FieldLabel>
          <Input
            autoComplete='off'
            data-1p-ignore
            id='connector-url'
            inputMode='url'
            onChange={(event) => edit('url')(event.target.value)}
            placeholder='https://example.com/mcp'
            value={fields.url}
          />
          <FieldError>{fieldMessage(create.error, urlStatuses)}</FieldError>
        </Field>
      </FieldGroup>
      <DialogFooter>
        <Button onClick={onBack} type='button' variant='ghost'>
          Back
        </Button>
        <Button
          disabled={
            !fields.name.trim() || !fields.url.trim() || create.isPending
          }
          type='submit'
        >
          {create.isPending ? 'Connecting…' : 'Add'}
        </Button>
      </DialogFooter>
    </form>
  );
}

function status(added: boolean, adding: boolean, about: string) {
  if (added) {
    return 'Added';
  }

  return adding ? 'Connecting…' : about;
}

function Services({
  connectors,
  onByUrl,
  onClose,
}: {
  connectors: readonly Connector[];
  onByUrl: () => void;
  onClose: () => void;
}) {
  const create = useConnectorsUpdate(createConnector);

  const add = (service: ConnectorFields) =>
    create.mutate(service, {
      onSuccess: (state) => {
        const added = state.connectors.find(({ url }) => url === service.url);

        onClose();

        if (added?.status === 'unauthorized') {
          openSignIn(added.id);
        }
      },
    });

  return (
    <div className='flex flex-col gap-6'>
      <DialogHeader>
        <DialogTitle>Add connector</DialogTitle>
        <DialogDescription>
          Pick a service and sign in to give Lab its tools.
        </DialogDescription>
      </DialogHeader>
      <div className='flex flex-col gap-3'>
        <ul className='grid gap-2 sm:grid-cols-2'>
          {services.map(({ about, name, url }) => {
            const added = connectors.some((connector) => connector.url === url);

            const adding = create.isPending && create.variables.url === url;

            return (
              <li key={url}>
                <Button
                  className='h-auto w-full justify-start gap-3 rounded-card p-3 text-left font-normal'
                  disabled={added || create.isPending}
                  onClick={() => add({ name, url })}
                  variant='outline'
                >
                  <ConnectorLogo host={new URL(url).host} />
                  <span className='flex min-w-0 flex-col'>
                    <span className='font-medium'>{name}</span>
                    <span className='truncate text-muted-foreground'>
                      {status(added, adding, about)}
                    </span>
                  </span>
                </Button>
              </li>
            );
          })}
        </ul>
      </div>
      <DialogFooter>
        <Button onClick={onClose} variant='ghost'>
          Cancel
        </Button>
        <Button onClick={onByUrl} variant='outline'>
          Add by URL
        </Button>
      </DialogFooter>
    </div>
  );
}

export function AddConnector({
  connectors,
  fields,
  onAdded,
  onChange,
  onClose,
}: {
  connectors: readonly Connector[];
  fields: ConnectorFields;
  onAdded: (fields: ConnectorFields) => void;
  onChange: (fields: ConnectorFields) => void;
  onClose: () => void;
}) {
  const [byUrl, setByUrl] = useState(fields.name !== '' || fields.url !== '');

  if (byUrl) {
    return (
      <ByUrl
        fields={fields}
        onAdded={onAdded}
        onBack={() => setByUrl(false)}
        onChange={onChange}
        onClose={onClose}
      />
    );
  }

  return (
    <Services
      connectors={connectors}
      onByUrl={() => setByUrl(true)}
      onClose={onClose}
    />
  );
}
