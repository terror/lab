import { clearStored, setStorageUser } from '@/lib/storage';
import { toast } from 'sonner';
import { afterEach, beforeEach, vi } from 'vitest';

const pageAttributes = [
  'class',
  'data-code-font',
  'data-font',
  'data-keyboard',
  'style',
];

beforeEach(() => {
  setStorageUser('foo');
});

afterEach(() => {
  vi.useRealTimers();
  toast.dismiss();
  clearStored();
  window.localStorage.clear();
  window.sessionStorage.clear();

  for (const name of pageAttributes) {
    document.documentElement.removeAttribute(name);
  }
});
