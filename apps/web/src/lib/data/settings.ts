import { usePhone } from '@/lib/media';
import { readStored } from '@/lib/storage';
import type { Preferences } from '@lab/protocol/preferences';
import type { QueryClient } from '@tanstack/react-query';
import {
  Bell,
  Brain,
  FlaskConical,
  Gauge,
  Keyboard,
  KeyRound,
  type LucideIcon,
  Monitor,
  Palette,
  Plug,
  Trash2,
  UserRound,
  UsersRound,
  WandSparkles,
} from 'lucide-react';
import { z } from 'zod';

import { cloudComputerQueryOptions, computerQueryOptions } from './computer';
import {
  connectorServicesQueryOptions,
  connectorsQueryOptions,
} from './connectors';
import { memoryQueryOptions } from './memory';
import { modelsQueryOptions } from './models';
import { peopleQueryOptions } from './people';
import { profileQueryOptions, useAdmin } from './profile';
import { providersQueryOptions } from './providers';
import { readySoon } from './ready';
import { matches, matchesWords } from './search';
import { skillsQueryOptions } from './skills';
import { trashQueryOptions } from './trash';
import {
  USAGE_YEAR,
  budgetQueryOptions,
  usageQueryOptions,
  usageRange,
} from './usage';

const settingsGroups = [
  ['profile', 'appearance', 'notifications', 'shortcuts'],
  ['memory', 'skills', 'connectors', 'computer'],
  ['usage', 'trash'],
  ['workspace', 'providers'],
  ['labs'],
] as const;

export type SettingsSection = (typeof settingsGroups)[number][number];

const settingsSections: SettingsSection[] = settingsGroups.flat();

export const settingsIcons: Record<SettingsSection, LucideIcon> = {
  appearance: Palette,
  computer: Monitor,
  connectors: Plug,
  labs: FlaskConical,
  memory: Brain,
  notifications: Bell,
  profile: UserRound,
  providers: KeyRound,
  shortcuts: Keyboard,
  skills: WandSparkles,
  trash: Trash2,
  usage: Gauge,
  workspace: UsersRound,
};

export const settingsLabels: Record<SettingsSection, string> = {
  appearance: 'Appearance',
  computer: 'Computer',
  connectors: 'Connectors',
  labs: 'Labs',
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
  appearance: [],
  computer: ['sandbox', 'internet access', 'this mac', 'folder', 'files'],
  connectors: ['mcp', 'integrations', 'services', 'tools'],
  labs: ['experiments', 'beta'],
  memory: ['memories', 'remember', 'reference other chats'],
  notifications: ['alerts'],
  profile: [
    'account',
    'name',
    'picture',
    'avatar',
    'instructions',
    'export data',
    'delete account',
    'coding agents',
  ],
  providers: ['api keys', 'local models', 'models', 'ollama'],
  shortcuts: [],
  skills: ['reusable instructions'],
  trash: ['deleted chats', 'restore'],
  usage: ['spending', 'cost', 'budget', 'limit', 'tokens'],
  workspace: [
    'people',
    'invite',
    'default model',
    'allowed models',
    'image model',
  ],
};

const preferenceWords: Record<
  keyof Preferences,
  { section: SettingsSection; words: string[] } | null
> = {
  chatSort: null,
  codeFont: { section: 'appearance', words: ['code font'] },
  developerMode: { section: 'profile', words: ['developer mode'] },
  flags: { section: 'labs', words: ['feature flags', 'markdown'] },
  followUp: { section: 'profile', words: ['steer', 'queue'] },
  font: { section: 'appearance', words: ['font'] },
  fontSize: { section: 'appearance', words: ['font size', 'text size'] },
  hints: null,
  lineNumbers: { section: 'appearance', words: ['line numbers'] },
  scene: { section: 'appearance', words: ['home scene'] },
  shortcuts: { section: 'shortcuts', words: ['keyboard', 'hotkeys'] },
  theme: { section: 'appearance', words: ['dark mode', 'light mode', 'theme'] },
};

const adminSections: SettingsSection[] = ['providers', 'workspace'];

const keyboardSections: SettingsSection[] = ['shortcuts'];

export const openingSection: SettingsSection = 'profile';

export function settingMatches(section: SettingsSection, query: string) {
  return (
    matches(settingsLabels[section], query) ||
    matchesWords(settingsWords[section], query) ||
    Object.values(preferenceWords).some(
      (preference) =>
        preference?.section === section && matchesWords(preference.words, query)
    )
  );
}

export function useSettingsGroups(): SettingsSection[][] {
  const admin = useAdmin();
  const phone = usePhone();

  const hidden: SettingsSection[] = [
    ...(admin ? [] : adminSections),
    ...(phone ? keyboardSections : []),
  ];

  return settingsGroups
    .map((group) => group.filter((section) => !hidden.includes(section)))
    .filter((group) => group.length > 0);
}

export function useSettingsSections() {
  return useSettingsGroups().flat();
}

export const settingsSearchSchema = z.object({
  connector: z.number().int().optional().catch(undefined),
  error: z.string().optional().catch(undefined),
  section: z.enum(settingsSections).optional().catch(undefined),
});

const sectionQueries: Partial<
  Record<SettingsSection, (queryClient: QueryClient) => Promise<unknown>[]>
> = {
  computer: (queryClient) => [
    queryClient.query({ ...computerQueryOptions, staleTime: 'static' }),
    queryClient.query({ ...cloudComputerQueryOptions, staleTime: 'static' }),
  ],
  connectors: (queryClient) => [
    queryClient.query({ ...connectorsQueryOptions, staleTime: 'static' }),
    queryClient.query({
      ...connectorServicesQueryOptions,
      staleTime: 'static',
    }),
  ],
  memory: (queryClient) => [
    queryClient.query({ ...memoryQueryOptions, staleTime: 'static' }),
  ],
  profile: (queryClient) => [
    queryClient.query({ ...memoryQueryOptions, staleTime: 'static' }),
  ],
  providers: (queryClient) => [
    queryClient.query({ ...providersQueryOptions, staleTime: 'static' }),
  ],
  skills: (queryClient) => [
    queryClient.query({ ...skillsQueryOptions, staleTime: 'static' }),
  ],
  trash: (queryClient) => [
    queryClient.query({ ...trashQueryOptions, staleTime: 'static' }),
  ],
  usage: (queryClient) => [
    queryClient.query({ ...budgetQueryOptions, staleTime: 'static' }),
    queryClient.query({
      ...usageQueryOptions(readStored(...usageRange)),
      staleTime: 'static',
    }),
    queryClient.query({
      ...usageQueryOptions(USAGE_YEAR),
      staleTime: 'static',
    }),
  ],
  workspace: (queryClient) => [
    queryClient.query({ ...modelsQueryOptions, staleTime: 'static' }),
    queryClient.query({ ...peopleQueryOptions, staleTime: 'static' }),
  ],
};

export function openSettings(
  queryClient: QueryClient,
  section: SettingsSection = openingSection
) {
  return readySoon([
    queryClient.query({ ...profileQueryOptions, staleTime: 'static' }),
    ...(sectionQueries[section]?.(queryClient) ?? []),
  ]);
}
