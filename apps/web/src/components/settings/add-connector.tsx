import { ConnectorLogo } from '@/components/shared/connector-logo';
import { DialogForm } from '@/components/shared/dialog-form';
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
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from '@/components/ui/input-group';
import { fieldMessage } from '@/lib/data/client';
import {
  type Connector,
  type ConnectorFields,
  connectorServicesQueryOptions,
  createConnector,
  openSignIn,
  useConnectorsUpdate,
} from '@/lib/data/connectors';
import { cn } from '@/lib/utils';
import { CONNECTOR_NAME_LENGTH } from '@lab/protocol/lengths';
import { useQuery } from '@tanstack/react-query';
import { Search } from 'lucide-react';
import { useState } from 'react';

import { KeyField } from './connector-key';

const SHOWN = 4;

const openServices = [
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

const keyServices = [
  {
    about: 'Deploys and logs',
    keysUrl: 'https://dashboard.render.com/u/settings',
    name: 'Render',
    url: 'https://mcp.render.com/mcp',
  },
];

function keyService(url: string) {
  return keyServices.find((service) => service.url === url);
}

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

  const onSubmit = () => {
    create.mutate(fields, { onSuccess: onClose });
  };

  const [service] = useState(() => keyService(fields.url));

  return (
    <DialogForm
      action={create.isPending ? 'Connecting…' : 'Add'}
      cancel='Back'
      description={
        service
          ? 'Connect with an API key. Lab can do whatever the key allows.'
          : 'Connect a remote MCP server by its URL. If it needs you to sign in, Lab will ask after you add it.'
      }
      label='Connector'
      onCancel={onBack}
      onSubmit={onSubmit}
      ready={
        Boolean(fields.name.trim()) &&
        Boolean(fields.url.trim()) &&
        (!service || Boolean(fields.apiKey?.trim())) &&
        !create.isPending
      }
      title={service ? `Add ${service.name}` : 'Add by URL'}
    >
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
        <KeyField
          focus={service !== undefined}
          onChange={edit('apiKey')}
          placeholder={
            service ? `Paste your ${service.name} API key` : 'Optional'
          }
          value={fields.apiKey ?? ''}
        >
          {service && (
            <>
              Create one in your{' '}
              <a href={service.keysUrl} rel='noreferrer' target='_blank'>
                {service.name} settings
              </a>
              .{' '}
            </>
          )}
          Stored encrypted and only sent to this connector.
        </KeyField>
      </FieldGroup>
    </DialogForm>
  );
}

function status(added: boolean, adding: boolean, about: string) {
  if (added) {
    return 'Added';
  }

  return adding ? 'Connecting…' : about;
}

function matches(
  { about, name }: { about: string; name: string },
  query: string
) {
  return `${name} ${about}`.toLowerCase().includes(query);
}

function Services({
  connectors,
  onByUrl,
  onClose,
  onKey,
}: {
  connectors: readonly Connector[];
  onByUrl: () => void;
  onClose: () => void;
  onKey: (service: ConnectorFields) => void;
}) {
  const create = useConnectorsUpdate(createConnector);

  const configured = useQuery(connectorServicesQueryOptions);

  const [expanded, setExpanded] = useState(false);
  const [search, setSearch] = useState('');

  const [owned] = useState(() => new Set(connectors.map(({ url }) => url)));

  const all = [
    ...(configured.data?.services ?? []),
    ...openServices,
    ...keyServices,
  ];

  const services = [
    ...all.filter(({ url }) => !owned.has(url)),
    ...all.filter(({ url }) => owned.has(url)),
  ];

  const query = search.trim().toLowerCase();

  const found = services.filter((service) => matches(service, query));

  const shown = query || expanded ? found : found.slice(0, SHOWN);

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
        <InputGroup>
          <InputGroupAddon>
            <Search aria-hidden='true' />
          </InputGroupAddon>
          <InputGroupInput
            aria-label='Search services'
            onChange={(event) => setSearch(event.target.value)}
            placeholder='Search services'
            value={search}
          />
        </InputGroup>
        <div
          className={cn(
            'flex flex-col gap-3',
            expanded ? 'h-96' : 'h-82 sm:h-45'
          )}
        >
          <ul className='-m-1 grid min-h-0 content-start gap-2 overflow-y-auto p-1 sm:grid-cols-2'>
            {shown.map(({ about, name, url }) => {
              const added = connectors.some(
                (connector) => connector.url === url
              );

              const adding = create.isPending && create.variables.url === url;

              return (
                <li key={url}>
                  <Button
                    className='h-auto w-full justify-start gap-3 rounded-card p-3 text-left font-normal'
                    disabled={added || create.isPending}
                    onClick={() =>
                      (keyService(url) ? onKey : add)({ name, url })
                    }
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
            {shown.length === 0 && (
              <li className='col-span-full py-6 text-center text-muted-foreground'>
                No matches
              </li>
            )}
          </ul>
          {shown.length < found.length && (
            <Button
              className='self-center'
              onClick={() => setExpanded(true)}
              size='sm'
              variant='quiet'
            >
              Show more
            </Button>
          )}
        </div>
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
        onBack={() => {
          setByUrl(false);

          if (keyService(fields.url)) {
            onChange(blankConnector);
          }
        }}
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
      onKey={(service) => {
        onChange(service);
        setByUrl(true);
      }}
    />
  );
}
