import preview from '../../../.storybook/preview';
import { themes } from '../../../.storybook/themes';
import { ConnectorLogo } from './connector-logo';

const hosts = [
  'api.githubcopilot.com',
  'mcp.notion.com',
  'mcp.figma.com',
  'mcp.deepwiki.com',
  'mcp.linear.app',
  'mcp.sentry.dev',
];

const meta = preview.meta({
  component: ConnectorLogo,
  decorators: [themes],
  parameters: {
    docs: {
      description: {
        component:
          'The face of a connector. A service Lab has a logo for shows it, matched by domain, and any other gets a sigil drawn from its host, so it looks the same every time you add it. Always put the name beside it.',
      },
    },
  },
  tags: ['autodocs'],
  title: 'Patterns/Connector logo',
});

export const Default = meta.story({ args: { host: 'mcp.deepwiki.com' } });

export const All = meta.story({
  args: { host: 'mcp.deepwiki.com' },
  render: () => (
    <div className='flex flex-col gap-3'>
      {hosts.map((host) => (
        <div key={host} className='flex items-center gap-3 text-sm'>
          <ConnectorLogo host={host} />
          {host}
        </div>
      ))}
    </div>
  ),
});
