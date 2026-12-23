import { useAdmin } from '@/lib/data/profile';
import { inPhoneApp } from '@/lib/native';
import {
  type SettingsSection,
  settingsSections,
  visibleSections,
} from '@lab/client/settings';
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

export function useSettingsSections() {
  return visibleSections({ admin: useAdmin(), phone: inPhoneApp() });
}

export const settingsSearchSchema = z.object({
  section: z
    .enum(settingsSections)
    .optional()
    .catch(({ value }) => (value === 'people' ? 'workspace' : undefined)),
});
