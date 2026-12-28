import { clearStored, setStorageUser } from '@/lib/storage';
import { toast } from 'sonner';
import { afterEach, beforeEach } from 'vitest';

beforeEach(() => {
  setStorageUser('foo');
});

afterEach(() => {
  toast.dismiss();
  clearStored();
  window.localStorage.clear();
  window.sessionStorage.clear();
});
