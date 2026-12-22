import { useAdmin } from '@/lib/data/profile';
import {
  Bell,
  Brain,
  Gauge,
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

const settingsSections = [
  'appearance',
  'notifications',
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

export const settingsSectionInfo: Record<
  SettingsSection,
  { admin?: true; icon: LucideIcon; label: string }
> = {
  appearance: { icon: Palette, label: 'Appearance' },
  computer: { icon: Monitor, label: 'Computer' },
  connectors: { icon: Plug, label: 'Connectors' },
  memory: { icon: Brain, label: 'Memory' },
  notifications: { icon: Bell, label: 'Notifications' },
  profile: { icon: UserRound, label: 'Profile' },
  providers: { admin: true, icon: KeyRound, label: 'Providers' },
  skills: { icon: WandSparkles, label: 'Skills' },
  trash: { icon: Trash2, label: 'Trash' },
  usage: { icon: Gauge, label: 'Usage' },
  workspace: { admin: true, icon: UsersRound, label: 'Workspace' },
};

export function useSettingsSections() {
  const admin = useAdmin();

  return settingsSections.filter(
    (section) => admin || !settingsSectionInfo[section].admin
  );
}

export const settingsSearchSchema = z.object({
  section: z
    .enum(settingsSections)
    .optional()
    .catch(({ value }) => (value === 'people' ? 'workspace' : undefined)),
});
