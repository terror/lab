import { SettingRow } from '@/components/settings/setting-row';
import { PageHeader } from '@/components/ui/page';
import { Switch } from '@/components/ui/switch';
import { onPermissionChange } from '@/lib/desktop/notifications';
import { alertPermission, showAlert, useAlertSetting } from '@/lib/feel/alerts';
import { notifyError } from '@/lib/feel/notify';
import { inHomeScreenApp } from '@/lib/home-screen';
import { host } from '@/lib/host';
import { startPush, stopPush, usesPush } from '@/lib/push';
import { useEffect, useState } from 'react';

function blocked() {
  if (host.can('notifications.show')) {
    return 'Your Mac is blocking notifications. Allow them for Lab in System Settings.';
  }

  return inHomeScreenApp()
    ? 'Your phone is blocking notifications. Allow them for Lab in Settings.'
    : 'Your browser is blocking notifications. Allow them for Lab in its site settings.';
}

function describe(permission: ReturnType<typeof alertPermission>) {
  if (permission === 'denied') {
    return blocked();
  }

  if (permission === 'unsupported') {
    return navigator.standalone === false && navigator.maxTouchPoints > 0
      ? 'Add Lab to your home screen to get notifications.'
      : 'This browser can’t show notifications.';
  }

  return usesPush()
    ? 'On this device, even while Lab is closed.'
    : 'On this device, while Lab is open in the background.';
}

export function Notifications() {
  const [on, setOn] = useAlertSetting();
  const [permission, setPermission] = useState(alertPermission);

  useEffect(
    () => onPermissionChange(() => setPermission(alertPermission())),
    []
  );

  const onCheckedChange = async (next: boolean) => {
    if (!next) {
      if (usesPush()) {
        await stopPush();
      }

      setOn(false);

      return;
    }

    const answer = await Notification.requestPermission();

    if (answer !== 'granted') {
      setPermission(answer);

      return;
    }

    if (usesPush()) {
      setPermission(answer);

      await startPush();

      setOn(true);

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
              onCheckedChange={(next) => {
                onCheckedChange(next).catch(() =>
                  notifyError('Couldn’t change notifications. Try again.')
                );
              }}
            />
          }
          description={describe(permission)}
          htmlFor='alerts'
          label='When a chat needs you or finishes'
        />
      </ul>
    </>
  );
}
