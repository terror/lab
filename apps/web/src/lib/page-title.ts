import { useEffect } from 'react';

export function usePageTitle(title: string) {
  useEffect(() => {
    document.title = `${title} · Lab`;

    return () => {
      document.title = 'Lab';
    };
  }, [title]);
}
