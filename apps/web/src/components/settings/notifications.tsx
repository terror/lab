import { SettingRow } from '@/components/settings/setting-row';
import { PageHeader } from '@/components/ui/page';
import { Switch } from '@/components/ui/switch';
import { alertPermission, showAlert, useAlertSetting } from '@/lib/feel/alerts';
import { inDesktopApp, onNative } from '@/lib/native';
import { useEffect, useState } from 'react';

const descriptions: Record<ReturnType<typeof alertPermission>, string> = {
  default: 'On this device, while Lab is open in the background.',
  denied: inDesktopApp()
    ? 'Your Mac is blocking notifications. Allow them for Lab in System Settings.'
    : 'Your browser is blocking notifications. Allow them for Lab in its site settings.',
  granted: 'On this device, while Lab is open in the background.',
  unsupported: 'This browser can’t show notifications.',
};

export function Notifications() {
  const [on, setOn] = useAlertSetting();
  const [permission, setPermission] = useState(alertPermission);

  useEffect(
    () => onNative('lab:permission', () => setPermission(alertPermission())),
    []
  );

  const onCheckedChange = async (next: boolean) => {
    if (!next) {
      setOn(false);

      return;
    }

    const answer = await Notification.requestPermission();

    if (answer !== 'granted') {
      setPermission(answer);

      return;
    }

    const shown = showAlert('Notifications are on', {
      body: 'Lab will tell you when a chat needs you or finishes.',
      tag: 'lab-alerts',
    });

    setPermission(shown ? answer : 'unsupported');
    setOn(shown);
  };

  return (
    <>
      <PageHeader
        description='Know when to come back to a chat.'
        title='Notifications'
      />
      <ul className='flex flex-col gap-0.5'>
        <SettingRow
          control={
            <Switch
              checked={on && permission === 'granted'}
              disabled={permission === 'denied' || permission === 'unsupported'}
              id='alerts'
              onCheckedChange={(next) => void onCheckedChange(next)}
            />
          }
          description={descriptions[permission]}
          htmlFor='alerts'
          label='When a chat needs you or finishes'
        />
      </ul>
    </>
  );
}
