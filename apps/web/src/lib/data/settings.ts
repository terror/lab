import { readStored } from '@/lib/storage';
import {
  type SettingsSection,
  settingsSections,
  visibleGroups,
} from '@lab/client/settings';
import type { QueryClient } from '@tanstack/react-query';
import {
  Bell,
  Brain,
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

import { computerQueryOptions } from './computer';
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
import { skillsQueryOptions } from './skills';
import { trashQueryOptions } from './trash';
import { budgetQueryOptions, usageQueryOptions, usageRange } from './usage';

export const settingsIcons: Record<SettingsSection, LucideIcon> = {
  appearance: Palette,
  computer: Monitor,
  connectors: Plug,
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

export const openingSection: SettingsSection = 'profile';

export function useSettingsGroups() {
  return visibleGroups({ admin: useAdmin() });
}

export function useSettingsSections() {
  return useSettingsGroups().flat();
}

export const settingsSearchSchema = z.object({
  error: z.string().optional().catch(undefined),
  section: z.enum(settingsSections).optional().catch(undefined),
});

const sectionQueries: Partial<
  Record<SettingsSection, (queryClient: QueryClient) => Promise<unknown>[]>
> = {
  computer: (queryClient) => [
    queryClient.query({ ...computerQueryOptions, staleTime: 'static' }),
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
