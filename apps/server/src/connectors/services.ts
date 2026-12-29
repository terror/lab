import { env } from '../env';

function services() {
  return [
    {
      about: 'Code and pull requests',
      clientId: env.GITHUB_CLIENT_ID,
      clientSecret: env.GITHUB_CLIENT_SECRET,
      issuer: 'https://github.com/login/oauth',
      name: 'GitHub',
      scope: 'repo read:org read:user notifications',
      url: 'https://api.githubcopilot.com/mcp/',
    },
  ].flatMap(({ clientId, clientSecret, ...service }) =>
    clientId && clientSecret ? [{ ...service, clientId, clientSecret }] : []
  );
}

export function listServices() {
  return services().map(({ about, name, url }) => ({ about, name, url }));
}

export function connectorService(url: string) {
  return services().find((service) => service.url === url);
}
