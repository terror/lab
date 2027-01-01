export const TOOL_CHOICES = ['allow', 'ask', 'off'] as const;

export type ToolChoice = (typeof TOOL_CHOICES)[number];

export type SavedToolChoice = ToolChoice | 'allowReads';

type ConnectorService = {
  about: string;
  domain: string;
  name: string;
  url: string;
} & (
  | { access: 'client' }
  | { access: 'key'; keysUrl: string }
  | { access: 'open' }
);

export const connectorServices = {
  gmail: {
    about: 'Mail, drafts and labels',
    access: 'client',
    domain: 'gmailmcp.googleapis.com',
    name: 'Gmail',
    url: 'https://gmailmcp.googleapis.com/mcp/v1',
  },
  googleCalendar: {
    about: 'Events and free time',
    access: 'client',
    domain: 'calendarmcp.googleapis.com',
    name: 'Google Calendar',
    url: 'https://calendarmcp.googleapis.com/mcp/v1',
  },
  googleDrive: {
    about: 'Files and folders',
    access: 'client',
    domain: 'drivemcp.googleapis.com',
    name: 'Google Drive',
    url: 'https://drivemcp.googleapis.com/mcp/v1',
  },
  googleDocs: {
    about: 'Text documents',
    access: 'client',
    domain: 'docsmcp.googleapis.com',
    name: 'Google Docs',
    url: 'https://docsmcp.googleapis.com/mcp/v1',
  },
  googleSheets: {
    about: 'Spreadsheets',
    access: 'client',
    domain: 'sheetsmcp.googleapis.com',
    name: 'Google Sheets',
    url: 'https://sheetsmcp.googleapis.com/mcp/v1',
  },
  googleSlides: {
    about: 'Presentations',
    access: 'client',
    domain: 'slidesmcp.googleapis.com',
    name: 'Google Slides',
    url: 'https://slidesmcp.googleapis.com/mcp/v1',
  },
  googleTasks: {
    about: 'Tasks and lists',
    access: 'client',
    domain: 'tasksmcp.googleapis.com',
    name: 'Google Tasks',
    url: 'https://tasksmcp.googleapis.com/mcp/v1',
  },
  github: {
    about: 'Code and pull requests',
    access: 'client',
    domain: 'githubcopilot.com',
    name: 'GitHub',
    url: 'https://api.githubcopilot.com/mcp/',
  },
  notion: {
    about: 'Pages and databases',
    access: 'open',
    domain: 'notion.com',
    name: 'Notion',
    url: 'https://mcp.notion.com/mcp',
  },
  todoist: {
    about: 'Tasks and projects',
    access: 'open',
    domain: 'todoist.net',
    name: 'Todoist',
    url: 'https://ai.todoist.net/mcp',
  },
  linear: {
    about: 'Issues and projects',
    access: 'open',
    domain: 'linear.app',
    name: 'Linear',
    url: 'https://mcp.linear.app/mcp',
  },
  airtable: {
    about: 'Bases and records',
    access: 'open',
    domain: 'airtable.com',
    name: 'Airtable',
    url: 'https://mcp.airtable.com/mcp',
  },
  sentry: {
    about: 'Errors and alerts',
    access: 'open',
    domain: 'sentry.dev',
    name: 'Sentry',
    url: 'https://mcp.sentry.dev/mcp',
  },
  vercel: {
    about: 'Deployments and logs',
    access: 'open',
    domain: 'vercel.com',
    name: 'Vercel',
    url: 'https://mcp.vercel.com/',
  },
  cloudflare: {
    about: 'Sites, storage and DNS',
    access: 'open',
    domain: 'cloudflare.com',
    name: 'Cloudflare',
    url: 'https://mcp.cloudflare.com/mcp',
  },
  railway: {
    about: 'Services and logs',
    access: 'open',
    domain: 'railway.com',
    name: 'Railway',
    url: 'https://mcp.railway.com',
  },
  render: {
    about: 'Deploys and logs',
    access: 'key',
    domain: 'render.com',
    keysUrl: 'https://dashboard.render.com/u/settings',
    name: 'Render',
    url: 'https://mcp.render.com/mcp',
  },
} as const satisfies Record<string, ConnectorService>;

type Services = typeof connectorServices;

export type ConnectorServiceId = keyof Services;

export type ClientServiceId = {
  [Id in ConnectorServiceId]: Services[Id]['access'] extends 'client'
    ? Id
    : never;
}[ConnectorServiceId];
