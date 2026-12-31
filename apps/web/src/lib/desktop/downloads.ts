import { notify, notifyError } from '@/lib/feel/notify';

import { onNative } from './native';

export function installDesktopDownloads() {
  return onNative('lab:download', (outcome) => {
    if (outcome === 'saved') {
      notify('Saved to your Downloads folder.');
      return;
    }

    notifyError('Couldn’t download the file. Try again.');
  });
}
