import { copyText } from '@/lib/clipboard';
import { notify, notifyError } from '@/lib/feel/notify';

export function copyWith(message: string, text: string) {
  void copyText(text)
    .then(() => notify(message))
    .catch((error: Error) => notifyError(error.message));
}
