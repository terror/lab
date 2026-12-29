import { env } from '../env';

type Service = {
  about: string;
  clientId: string | undefined;
  clientSecret: string | undefined;
  issuer: string;
  name: string;
  parameters: Record<string, string>;
  scope: string;
  url: string;
};

function services() {
  const known: Service[] = [
    {
      about: 'Mail, drafts and labels',
      clientId: env.GMAIL_CLIENT_ID,
      clientSecret: env.GMAIL_CLIENT_SECRET,
      issuer: 'https://accounts.google.com',
      name: 'Gmail',
      parameters: { access_type: 'offline', prompt: 'consent' },
      scope: 'https://www.googleapis.com/auth/gmail.modify',
      url: 'https://gmailmcp.googleapis.com/mcp/v1',
    },
    {
      about: 'Code and pull requests',
      clientId: env.GITHUB_CLIENT_ID,
      clientSecret: env.GITHUB_CLIENT_SECRET,
      issuer: 'https://github.com/login/oauth',
      name: 'GitHub',
      parameters: {},
      scope: 'repo read:org read:user notifications',
      url: 'https://api.githubcopilot.com/mcp/',
    },
  ];

  return known.flatMap(({ clientId, clientSecret, ...service }) =>
    clientId && clientSecret ? [{ ...service, clientId, clientSecret }] : []
  );
}

export function listServices() {
  return services().map(({ about, name, url }) => ({ about, name, url }));
}

export function connectorService(url: string) {
  return services().find((service) => service.url === url);
}
