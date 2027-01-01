import { notify, notifyError } from '@/lib/feel/notify';
import { host } from '@/lib/host';

export function installDesktopDownloads() {
  return host.on('download.ended', (outcome) => {
    if (outcome === 'saved') {
      notify('Saved to your Downloads folder.');
      return;
    }

    notifyError('Couldn’t download the file. Try again.');
  });
}
