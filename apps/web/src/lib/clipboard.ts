import { notify, notifyError } from './feel/notify';

export async function copyText(text: string) {
  try {
    await navigator.clipboard.writeText(text);
  } catch (error) {
    throw new Error('Couldn’t copy that. Try again.', { cause: error });
  }
}

export function copyWith(message: string, text: string) {
  void copyText(text)
    .then(() => notify(message))
    .catch((error: Error) => notifyError(error.message));
}
