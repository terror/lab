import { useEffect, useState } from 'react';

export function usePointing(pointable: boolean) {
  const [picking, setPicking] = useState(false);
  const [pointed, setPointed] = useState(0);

  if (picking && !pointable) {
    setPicking(false);
  }

  useEffect(() => {
    if (!picking) {
      return undefined;
    }

    const cancel = ({ key }: KeyboardEvent) => {
      if (key === 'Escape') {
        setPicking(false);
      }
    };

    window.addEventListener('keydown', cancel);

    return () => window.removeEventListener('keydown', cancel);
  }, [picking]);

  return {
    finish: () => {
      setPicking(false);
      setPointed((count) => count + 1);
    },
    picking,
    pointed,
    toggle: () => setPicking((current) => !current),
  };
}
