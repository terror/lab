import { clearStored, setStorageUser } from '@/lib/storage';
import { afterEach, beforeEach } from 'vitest';

beforeEach(() => {
  setStorageUser('foo');
});

afterEach(() => {
  clearStored();
  window.localStorage.clear();
  window.sessionStorage.clear();
});
