import { matches, matchesWords } from './search';

export const settingsSections = [
  'appearance',
  'notifications',
  'shortcuts',
  'profile',
  'computer',
  'connectors',
  'memory',
  'skills',
  'providers',
  'usage',
  'trash',
  'workspace',
] as const;

export type SettingsSection = (typeof settingsSections)[number];

export const settingsLabels: Record<SettingsSection, string> = {
  appearance: 'Appearance',
  computer: 'Computer',
  connectors: 'Connectors',
  memory: 'Memory',
  notifications: 'Notifications',
  profile: 'Profile',
  providers: 'Providers',
  shortcuts: 'Shortcuts',
  skills: 'Skills',
  trash: 'Trash',
  usage: 'Usage',
  workspace: 'Workspace',
};

const settingsWords: Record<SettingsSection, string[]> = {
  appearance: [
    'dark mode',
    'light mode',
    'theme',
    'font',
    'text size',
    'code font',
    'line numbers',
  ],
  computer: ['sandbox', 'internet access'],
  connectors: ['mcp', 'integrations', 'services', 'tools'],
  memory: ['memories', 'remember', 'reference other chats'],
  notifications: ['alerts'],
  profile: [
    'account',
    'picture',
    'avatar',
    'instructions',
    'export data',
    'delete account',
  ],
  providers: ['api keys', 'models'],
  shortcuts: ['keyboard', 'hotkeys'],
  skills: ['reusable instructions'],
  trash: ['deleted chats', 'restore'],
  usage: ['spending', 'cost', 'budget', 'limit', 'tokens'],
  workspace: ['people', 'invite', 'default model'],
};

export function settingMatches(section: SettingsSection, query: string) {
  return (
    matches(settingsLabels[section], query) ||
    matchesWords(settingsWords[section], query)
  );
}

const adminSections: SettingsSection[] = ['providers', 'workspace'];

export function visibleSections({
  admin,
  phone,
}: {
  admin: boolean;
  phone: boolean;
}) {
  return settingsSections.filter(
    (section) =>
      (admin || !adminSections.includes(section)) &&
      !(phone && section === 'shortcuts')
  );
}
