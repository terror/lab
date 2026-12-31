import { type RefObject, useEffect, useState } from 'react';

export function usePointed<Day extends { date: string }>(
  chart: RefObject<HTMLElement | null>,
  daily: Day[],
  steps: Record<string, number>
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

  const onKeyDown = (event: React.KeyboardEvent, date: string) => {
    if (event.altKey || event.ctrlKey || event.metaKey) {
      return;
    }

    const index = daily.findIndex((entry) => entry.date === date);
    const ends: Record<string, number> = { End: daily.length - 1, Home: 0 };
    const step = steps[event.key];
    const target = step === undefined ? ends[event.key] : index + step;

    if (target === undefined) {
      return;
    }

    event.preventDefault();

    chart.current
      ?.querySelector<HTMLElement>(`[data-date='${daily[target]?.date}']`)
      ?.focus();
  };

  const dayProps = (date: string) => ({
    'data-active': date === shown || undefined,
    'data-date': date,
    onBlur: () =>
      setFocused((current) => (current === date ? undefined : current)),
    onFocus: (event: React.FocusEvent<HTMLElement>) => {
      setStop(date);

      if (event.currentTarget.matches(':focus-visible')) {
        setFocused(date);
      }
    },
    onKeyDown: (event: React.KeyboardEvent) => onKeyDown(event, date),
    tabIndex: date === reachable ? 0 : -1,
  });

  return { day: daily.find(({ date }) => date === shown), dayProps, pointer };
}
