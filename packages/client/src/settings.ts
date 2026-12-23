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
