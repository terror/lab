import { SettingRow } from '@/components/settings/setting-row';
import { Switch } from '@/components/ui/switch';
import { flagDetails, useFlag } from '@/lib/data/flags';
import { FLAGS, type Flag } from '@lab/protocol/preferences';

import { SettingsHeader } from './settings-header';

function FlagSetting({ flag }: { flag: Flag }) {
  const [on, setOn] = useFlag(flag);

  const { description, label } = flagDetails[flag];

  return (
    <SettingRow
      control={<Switch checked={on} id={flag} onCheckedChange={setOn} />}
      description={description}
      htmlFor={flag}
      label={label}
    />
  );
}

export function Labs() {
  return (
    <>
      <SettingsHeader
        description='Try features that aren’t finished yet.'
        section='labs'
      />
      <ul className='flex flex-col gap-0.5'>
        {FLAGS.map((flag) => (
          <FlagSetting key={flag} flag={flag} />
        ))}
      </ul>
    </>
  );
}
