import { type RefObject, useEffect, useState } from 'react';

export function usePointed<Day extends { date: string }>(
  chart: RefObject<HTMLElement | null>,
  daily: Day[]
) {
  const [pointed, setPointed] = useState<string>();
  const [focused, setFocused] = useState<string>();
  const [stop, setStop] = useState<string>();

  const shown = pointed ?? focused;

  const reachable = daily.some(({ date }) => date === stop)
    ? stop
    : daily.at(-1)?.date;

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

  const dayProps = (date: string) => ({
    'data-active': date === shown || undefined,
    onBlur: () =>
      setFocused((current) => (current === date ? undefined : current)),
    onFocus: (event: React.FocusEvent<HTMLElement>) => {
      setStop(date);

      if (event.currentTarget.matches(':focus-visible')) {
        setFocused(date);
      }
    },
    tabIndex: date === reachable ? 0 : -1,
  });

  return { day: daily.find(({ date }) => date === shown), dayProps, pointer };
}
