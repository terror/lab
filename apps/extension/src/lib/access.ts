import { useEffect, useState } from 'react';
import { browser } from 'wxt/browser';

import { readsPages } from './page';

export function useReadsPages() {
  const [allowed, setAllowed] = useState(false);

  useEffect(() => {
    const check = () => {
      void readsPages().then(setAllowed);
    };

    check();

    browser.permissions.onAdded.addListener(check);
    browser.permissions.onRemoved.addListener(check);

    return () => {
      browser.permissions.onAdded.removeListener(check);
      browser.permissions.onRemoved.removeListener(check);
    };
  }, []);

  return allowed;
}
