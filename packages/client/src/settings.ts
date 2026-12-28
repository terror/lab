import { matches, matchesWords } from './search';

const settingsGroups = [
  ['profile', 'appearance', 'notifications', 'shortcuts'],
  ['memory', 'skills', 'connectors', 'computer'],
  ['usage', 'trash'],
  ['workspace', 'providers'],
] as const;

export type SettingsSection = (typeof settingsGroups)[number][number];

export const settingsSections: SettingsSection[] = settingsGroups.flat();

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
  computer: ['sandbox', 'internet access', 'this mac', 'folder', 'files'],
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
    'developer mode',
    'coding agents',
  ],
  providers: ['api keys', 'models'],
  shortcuts: ['keyboard', 'hotkeys'],
  skills: ['reusable instructions'],
  trash: ['deleted chats', 'restore'],
  usage: ['spending', 'cost', 'budget', 'limit', 'tokens'],
  workspace: ['people', 'invite', 'default model', 'allowed models'],
};

export function settingMatches(section: SettingsSection, query: string) {
  return (
    matches(settingsLabels[section], query) ||
    matchesWords(settingsWords[section], query)
  );
}

const adminSections: SettingsSection[] = ['providers', 'workspace'];

type Viewer = { admin: boolean; phone: boolean };

export function visibleGroups({ admin, phone }: Viewer): SettingsSection[][] {
  return settingsGroups
    .map((group) =>
      group.filter(
        (section) =>
          (admin || !adminSections.includes(section)) &&
          !(phone && section === 'shortcuts')
      )
    )
    .filter((group) => group.length > 0);
}

export function visibleSections(viewer: Viewer) {
  return visibleGroups(viewer).flat();
}
