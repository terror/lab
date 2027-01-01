import {
  type ClientServiceId,
  connectorServices,
} from '@lab/protocol/connectors';

import { env } from '../env';

type Client = {
  clientId: string | undefined;
  clientSecret: string | undefined;
  issuer: string;
  parameters: Record<string, string>;
  scope: string;
};

type Service = Client & {
  about: string;
  clientId: string;
  clientSecret: string;
  name: string;
  url: string;
};

function clientKeys() {
  return {
    GITHUB: {
      clientId: env.GITHUB_CLIENT_ID,
      clientSecret: env.GITHUB_CLIENT_SECRET,
    },
    GMAIL: {
      clientId: env.GMAIL_CLIENT_ID,
      clientSecret: env.GMAIL_CLIENT_SECRET,
    },
  };
}

function googleClient(...scopes: string[]): Client {
  return {
    ...clientKeys().GMAIL,
    issuer: 'https://accounts.google.com',
    parameters: { access_type: 'offline', prompt: 'consent' },
    scope: scopes
      .map((scope) => `https://www.googleapis.com/auth/${scope}`)
      .join(' '),
  };
}

function serviceClients(): Record<ClientServiceId, Client> {
  return {
    gmail: googleClient('gmail.modify'),
    googleCalendar: googleClient(
      'calendar.events',
      'calendar.calendarlist.readonly'
    ),
    googleDrive: googleClient('drive.readonly', 'drive.file'),
    github: {
      ...clientKeys().GITHUB,
      issuer: 'https://github.com/login/oauth',
      parameters: {},
      scope: 'repo read:org read:user notifications',
    },
    googleDocs: googleClient('documents'),
    googleSheets: googleClient('spreadsheets'),
    googleSlides: googleClient('presentations'),
    googleTasks: googleClient('tasks'),
  };
}

function services(): Service[] {
  const clients = serviceClients();

  return (Object.keys(clients) as ClientServiceId[]).flatMap((id) => {
    const { about, name, url } = connectorServices[id];

    const { clientId, clientSecret, ...client } = clients[id];

    return clientId && clientSecret
      ? [{ about, name, url, ...client, clientId, clientSecret }]
      : [];
  });
}

export function warnOfHalfClients() {
  for (const [name, { clientId, clientSecret }] of Object.entries(
    clientKeys()
  )) {
    if (Boolean(clientId) === Boolean(clientSecret)) {
      continue;
    }

    const [given, missing] = clientId
      ? ['CLIENT_ID', 'CLIENT_SECRET']
      : ['CLIENT_SECRET', 'CLIENT_ID'];

    console.warn(
      `${name}_${given} is set without ${name}_${missing}, so people can’t connect it.`
    );
  }
}

export function listServices() {
  return services().map(({ about, name, url }) => ({ about, name, url }));
}

export function connectorService(url: string) {
  return services().find((service) => service.url === url);
}
