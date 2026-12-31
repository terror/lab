import { PageHeader } from '@/components/ui/page';
import { usePreference } from '@/lib/data/preferences';
import { type SettingsSection, settingsLabels } from '@/lib/data/settings';
import { sceneFor } from '@/scenes/scenes';
import { type ReactNode, useState } from 'react';

import { SettingsObject } from './settings-object';

export function SettingsHeader({
  actions,
  description,
  empty,
  section,
}: {
  actions?: ReactNode;
  description: string;
  empty?: boolean;
  section: SettingsSection;
}) {
  const [choice] = usePreference('scene');
  const [day] = useState(() => new Date());

  return (
    <PageHeader
      actions={
        <div className='flex flex-col-reverse items-end gap-3 @2xl:flex-row @2xl:gap-6'>
          {actions}
          <SettingsObject
            empty={empty}
            scene={sceneFor(choice, day)}
            section={section}
          />
        </div>
      }
      description={description}
      title={settingsLabels[section]}
    />
  );
}
