import { type Action, toast } from 'sonner';

const ERROR_MS = 10_000;

export function notify(
  message: string,
  options?: { action?: Action; duration?: number; id?: string }
) {
  toast(message, options);
}

export function dismissNotice(id: string) {
  toast.dismiss(id);
}

export function notifyError(message: string) {
  toast.error(message, { duration: ERROR_MS, id: message });
}

export function retryToast(message: string, onRetry: () => unknown) {
  toast.error(message, {
    action: { label: 'Retry', onClick: () => void onRetry() },
    duration: Infinity,
  });
}

export async function notifyWhile<T>(message: string, work: Promise<T>) {
  const id = toast.loading(message, { id: message });

  try {
    return await work;
  } finally {
    toast.dismiss(id);
  }
}

export function undoToast(message: string, onUndo: () => unknown) {
  notify(message, { action: { label: 'Undo', onClick: () => void onUndo() } });
}
