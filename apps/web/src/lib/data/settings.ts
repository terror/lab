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
import { loadOnce, readySoon } from './ready';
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

type Setting = {
  icon: LucideIcon;
  label: string;
  needs?: 'admin' | 'keyboard';
  words?: string[];
};

export const settings: Record<SettingsSection, Setting> = {
  appearance: { icon: Palette, label: 'Appearance' },
  computer: {
    icon: Monitor,
    label: 'Computer',
    words: ['sandbox', 'internet access', 'this mac', 'folder', 'files'],
  },
  connectors: {
    icon: Plug,
    label: 'Connectors',
    words: ['mcp', 'integrations', 'services', 'tools'],
  },
  labs: {
    icon: FlaskConical,
    label: 'Labs',
    words: ['experiments', 'beta'],
  },
  memory: {
    icon: Brain,
    label: 'Memory',
    words: ['memories', 'remember', 'reference other chats'],
  },
  notifications: {
    icon: Bell,
    label: 'Notifications',
    words: ['alerts'],
  },
  profile: {
    icon: UserRound,
    label: 'Profile',
    words: [
      'account',
      'name',
      'picture',
      'avatar',
      'instructions',
      'export data',
      'delete account',
      'coding agents',
      'getting started',
      'onboarding',
      'set up lab',
      'welcome',
    ],
  },
  providers: {
    icon: KeyRound,
    label: 'Providers',
    needs: 'admin',
    words: [
      'api keys',
      'dictation',
      'exa',
      'local models',
      'models',
      'ollama',
      'searxng',
      'web search',
    ],
  },
  shortcuts: { icon: Keyboard, label: 'Shortcuts', needs: 'keyboard' },
  skills: {
    icon: WandSparkles,
    label: 'Skills',
    words: ['reusable instructions'],
  },
  trash: {
    icon: Trash2,
    label: 'Trash',
    words: ['deleted chats', 'restore'],
  },
  usage: {
    icon: Gauge,
    label: 'Usage',
    words: ['spending', 'cost', 'budget', 'limit', 'tokens'],
  },
  workspace: {
    icon: UsersRound,
    label: 'Workspace',
    needs: 'admin',
    words: [
      'people',
      'invite',
      'default model',
      'allowed models',
      'image model',
    ],
  },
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
  welcome: null,
};

export const openingSection: SettingsSection = 'profile';

export function settingMatches(section: SettingsSection, query: string) {
  const { label, words = [] } = settings[section];

  return (
    matches(label, query) ||
    matchesWords(words, query) ||
    Object.values(preferenceWords).some(
      (preference) =>
        preference?.section === section && matchesWords(preference.words, query)
    )
  );
}

export function useSettingsGroups(): SettingsSection[][] {
  const has = { admin: useAdmin(), keyboard: !usePhone() };

  return settingsGroups
    .map((group) =>
      group.filter((section) => {
        const { needs } = settings[section];

        return !needs || has[needs];
      })
    )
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
    loadOnce(queryClient, computerQueryOptions),
    loadOnce(queryClient, cloudComputerQueryOptions),
  ],
  connectors: (queryClient) => [
    loadOnce(queryClient, connectorsQueryOptions),
    loadOnce(queryClient, connectorServicesQueryOptions),
  ],
  memory: (queryClient) => [loadOnce(queryClient, memoryQueryOptions)],
  profile: (queryClient) => [loadOnce(queryClient, memoryQueryOptions)],
  providers: (queryClient) => [loadOnce(queryClient, providersQueryOptions)],
  skills: (queryClient) => [loadOnce(queryClient, skillsQueryOptions)],
  trash: (queryClient) => [loadOnce(queryClient, trashQueryOptions)],
  usage: (queryClient) => [
    loadOnce(queryClient, budgetQueryOptions),
    loadOnce(queryClient, usageQueryOptions(readStored(...usageRange))),
    loadOnce(queryClient, usageQueryOptions(USAGE_YEAR)),
  ],
  workspace: (queryClient) => [
    loadOnce(queryClient, modelsQueryOptions),
    loadOnce(queryClient, peopleQueryOptions),
  ],
};

export function openSettings(
  queryClient: QueryClient,
  section: SettingsSection = openingSection
) {
  return readySoon([
    loadOnce(queryClient, profileQueryOptions),
    ...(sectionQueries[section]?.(queryClient) ?? []),
  ]);
}
