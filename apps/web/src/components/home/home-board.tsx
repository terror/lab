import { type HomeApp, homeKey, useArrangeHome } from '@/lib/data/home-apps';
import { cn } from '@/lib/utils';
import {
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';

import {
  GAP,
  type Grid,
  type Place,
  type Places,
  SMALLEST,
  STEP,
  arrange,
  gridFor,
  resize,
  settle,
  swap,
} from './home-grid';
import { type Handle, HomeTile } from './home-tile';
import type { Direction } from './home-tile-menu';

const DRAG_START = 4;

const EDGE = 56;

const EDGE_STEP = 12;

type Box = { height: number; left: number; top: number; width: number };

type Held = { box: Box; key: string; place: Place };

const steps = {
  down: { x: 0, y: 1 },
  left: { x: -1, y: 0 },
  right: { x: 1, y: 0 },
  up: { x: 0, y: -1 },
} as const satisfies Record<Direction, Pick<Place, 'x' | 'y'>>;

function boxOf({ height, width, x, y }: Place, { step }: Grid): Box {
  return {
    height: height * STEP - GAP,
    left: x * step,
    top: y * STEP,
    width: width * step - GAP,
  };
}

function placeOf({ height, left, top, width }: Box, { step }: Grid): Place {
  return {
    height: Math.max(SMALLEST, Math.round((height + GAP) / STEP)),
    width: Math.max(SMALLEST, Math.round((width + GAP) / step)),
    x: Math.round(left / step),
    y: Math.round(top / STEP),
  };
}

function styleOf({ height, left, top, width }: Box): CSSProperties {
  return { height, translate: `${left}px ${top}px`, width };
}

function useGrid() {
  const board = useRef<HTMLUListElement>(null);
  const [grid, setGrid] = useState<Grid>();

  useLayoutEffect(() => {
    const element = board.current;
    const frame = element?.closest<HTMLElement>('[data-slot=home-frame]');
    const anchor = frame?.querySelector<HTMLElement>('[data-slot=home-anchor]');

    if (!element || !frame || !anchor) {
      return undefined;
    }

    let resting = Infinity;

    const measure = () => {
      const phone = getComputedStyle(anchor).position === 'sticky';
      const style = getComputedStyle(frame);

      const across =
        frame.clientWidth -
        Number.parseFloat(style.paddingLeft) -
        Number.parseFloat(style.paddingRight) -
        48;

      resting = Math.min(resting, anchor.offsetHeight);
      element.style.marginTop = phone
        ? ''
        : `${resting - anchor.offsetHeight}px`;

      const above =
        element.getBoundingClientRect().top -
        frame.getBoundingClientRect().top +
        frame.scrollTop -
        GAP;

      const next = gridFor(across, above);

      setGrid((current) =>
        current &&
        current.above === next.above &&
        current.columns === next.columns &&
        current.step === next.step
          ? current
          : next
      );
    };

    measure();

    const observer = new ResizeObserver(measure);

    observer.observe(frame);
    observer.observe(anchor);

    return () => observer.disconnect();
  }, []);

  return { board, grid };
}

export function HomeBoard({
  apps,
  leaving,
}: {
  apps: HomeApp[];
  leaving: boolean;
}) {
  const { board, grid } = useGrid();
  const [held, setHeld] = useState<Held>();
  const [pressed, setPressed] = useState(false);
  const dragged = useRef(false);
  const save = useArrangeHome();

  const tiles = apps.map((app) => ({ key: homeKey(app), place: app.place }));

  const places: Places = grid ? settle(tiles, grid, held) : new Map();

  const keep = (changes: Places) => {
    const moved = apps.flatMap((app) => {
      const place = changes.get(homeKey(app));

      return place ? [{ ...app, place }] : [];
    });

    if (moved.length > 0) {
      save.mutate(moved);
    }
  };

  const shift = (key: string, direction: Direction): Places => {
    const place = places.get(key);

    if (!grid || !place) {
      return new Map();
    }

    if (grid.stacked) {
      return swap(tiles, key, direction === 'up' ? -1 : 1);
    }

    const { x, y } = steps[direction];

    return arrange(tiles, grid, {
      key,
      place: { ...place, x: place.x + x, y: place.y + y },
    });
  };

  const start = (
    {
      button,
      clientX,
      clientY,
      currentTarget,
      pointerId,
      target,
    }: ReactPointerEvent,
    key: string,
    handle: Handle
  ) => {
    const place = places.get(key);
    const frame = board.current?.closest('[data-slot=home-frame]');

    if (
      button !== 0 ||
      !(target instanceof Node) ||
      !currentTarget.contains(target) ||
      !grid ||
      grid.stacked ||
      !place ||
      !frame
    ) {
      return;
    }

    const from = boxOf(place, grid);
    const scrolled = frame.scrollTop;

    let latest: Held | undefined;

    dragged.current = false;
    setPressed(true);

    const move = (event: PointerEvent) => {
      if (event.pointerId !== pointerId) {
        return;
      }

      const across = event.clientX - clientX;
      const down = event.clientY - clientY + frame.scrollTop - scrolled;

      if (!latest && Math.hypot(across, down) < DRAG_START) {
        return;
      }

      if (!latest) {
        dragged.current = true;
        currentTarget.setPointerCapture(pointerId);
      }

      const { bottom, top } = frame.getBoundingClientRect();

      if (event.clientY > bottom - EDGE && event.movementY > 0) {
        frame.scrollBy(0, EDGE_STEP);
      } else if (event.clientY < top + EDGE && event.movementY < 0) {
        frame.scrollBy(0, -EDGE_STEP);
      }

      const least = SMALLEST * STEP - GAP;

      const box =
        handle === 'header'
          ? { ...from, left: from.left + across, top: from.top + down }
          : {
              ...from,
              height: Math.max(least, from.height + down),
              width: Math.min(
                Math.max(least, from.width + across),
                (grid.left + grid.columns) * grid.step - GAP - from.left
              ),
            };

      latest = { box, key, place: placeOf(box, grid) };
      setHeld(latest);
    };

    const stop = new AbortController();

    const end = (event: PointerEvent) => {
      if (event.pointerId !== pointerId) {
        return;
      }

      stop.abort();
      setHeld(undefined);
      setPressed(false);
      setTimeout(() => {
        dragged.current = false;
      });

      if (latest && event.type === 'pointerup') {
        keep(arrange(tiles, grid, latest));
      }
    };

    const { signal } = stop;

    window.addEventListener('pointermove', move, { signal });
    window.addEventListener('pointerup', end, { signal });
    window.addEventListener('pointercancel', end, { signal });
  };

  const movesFor = (key: string): Direction[] => {
    const options: Direction[] = grid?.stacked
      ? ['up', 'down']
      : ['left', 'right', 'up', 'down'];

    return options.filter((direction) => shift(key, direction).size > 0);
  };

  const bottom = Math.max(
    0,
    ...[...places.values()].map(({ height, y }) => (y + height) * STEP - GAP)
  );

  const target = held && places.get(held.key);

  return (
    <ul
      ref={board}
      aria-label='Apps'
      className={cn(
        'relative animate-in transition-opacity duration-base fade-in',
        leaving && 'opacity-0'
      )}
      inert={leaving}
      style={{ height: bottom }}
    >
      {grid && target && (
        <li
          aria-hidden='true'
          className='absolute top-0 left-0 rounded-xl border border-dashed border-foreground/30 bg-muted/60'
          style={styleOf(boxOf(target, grid))}
        />
      )}
      {apps.map((app) => {
        const key = homeKey(app);
        const place = places.get(key);

        if (!grid || !place) {
          return null;
        }

        const lifted = held?.key === key;

        return (
          <HomeTile
            key={key}
            app={app}
            dragged={dragged}
            lifted={lifted}
            movesFor={() => movesFor(key)}
            onMove={(direction) => keep(shift(key, direction))}
            onPress={(event, handle) => start(event, key, handle)}
            onSize={(size) => keep(resize(tiles, grid, key, size))}
            place={app.place ?? place}
            shielded={pressed}
            stacked={grid.stacked}
            style={styleOf(lifted ? held.box : boxOf(place, grid))}
          />
        );
      })}
    </ul>
  );
}
