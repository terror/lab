import { useEffect, useState } from 'react';

export function useTicks(ms: number) {
  const [ticks, setTicks] = useState(0);

  useEffect(() => {
    const timer = setInterval(() => setTicks((current) => current + 1), ms);

    return () => clearInterval(timer);
  }, [ms]);

  return ticks;
}
