import { type RefObject, useEffect, useState } from 'react';

export function usePointed(chart: RefObject<HTMLElement | null>) {
  const [pointed, setPointed] = useState<string>();

  useEffect(() => {
    if (pointed === undefined) {
      return undefined;
    }

    const away = (event: PointerEvent) => {
      if (
        !(event.target instanceof Node) ||
        !chart.current?.contains(event.target)
      ) {
        setPointed(undefined);
      }
    };

    document.addEventListener('pointerdown', away);

    return () => document.removeEventListener('pointerdown', away);
  }, [chart, pointed]);

  const pointer = (
    dateAt: (event: React.PointerEvent<HTMLDivElement>) => string | undefined
  ) => ({
    onPointerCancel: () => setPointed(undefined),
    onPointerDown: (event: React.PointerEvent<HTMLDivElement>) => {
      if (event.pointerType === 'touch') {
        const date = dateAt(event);

        setPointed((current) => (current === date ? undefined : date));
      }
    },
    onPointerLeave: (event: React.PointerEvent<HTMLDivElement>) => {
      if (event.pointerType !== 'touch') {
        setPointed(undefined);
      }
    },
    onPointerMove: (event: React.PointerEvent<HTMLDivElement>) => {
      if (event.pointerType !== 'touch' || event.buttons > 0) {
        setPointed(dateAt(event));
      }
    },
  });

  return { pointed, pointer };
}
