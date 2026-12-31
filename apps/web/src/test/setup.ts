import { clearStored, setStorageUser } from '@/lib/storage';
import { toast } from 'sonner';
import { afterEach, beforeEach, vi } from 'vitest';

beforeEach(() => {
  setStorageUser('foo');
});

afterEach(() => {
  vi.useRealTimers();
  toast.dismiss();
  clearStored();
  window.localStorage.clear();
  window.sessionStorage.clear();
});
