import { keptHeights } from '@/components/artifacts/frame-height';
import { type HomeApp, homeKey, useArrangeHome } from '@/lib/data/home-apps';
import { cn } from '@/lib/utils';
import {
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
  useCallback,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';

import {
  type Heights,
  fittedHeight,
  fittedTile,
  keptPlace,
  roomFor,
  roomOf,
} from './home-fit';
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

type Held = { box: Box; handle: Handle; key: string; place: Place };

const steps = {
  down: { x: 0, y: 1 },
  left: { x: -1, y: 0 },
  right: { x: 1, y: 0 },
  up: { x: 0, y: -1 },
} as const satisfies Record<Direction, Pick<Place, 'x' | 'y'>>;

function boxOf({ height, width, x, y }: Place, { step }: Grid): Box {
  return {
    height: roomFor(height),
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
  const [heights, setHeights] = useState<Heights>(keptHeights);
  const [pressed, setPressed] = useState(false);
  const dragged = useRef(false);
  const save = useArrangeHome();

  const onHeight = useCallback(
    (place: string, height: number) =>
      setHeights((current) =>
        current[place] === height ? current : { ...current, [place]: height }
      ),
    []
  );

  const tiles = apps.map((app) => fittedTile(app, heights));

  const places: Places = grid ? settle(tiles, grid, held) : new Map();

  const boxFor = (app: HomeApp, place: Place, on: Grid): Box => ({
    ...boxOf(place, on),
    height: fittedHeight(app, heights),
  });

  const keep = (changes: Places, sized?: string) => {
    const moved = apps.flatMap((app) => {
      const key = homeKey(app);
      const place = changes.get(key);

      return place
        ? [{ ...app, place: key === sized ? place : keptPlace(app, place) }]
        : [];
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
    app: HomeApp,
    handle: Handle
  ) => {
    const key = homeKey(app);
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

    const from = boxFor(app, place, grid);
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
        handle === 'bar'
          ? { ...from, left: from.left + across, top: from.top + down }
          : {
              ...from,
              height: Math.max(least, from.height + down),
              width: Math.min(
                Math.max(least, from.width + across),
                (grid.left + grid.columns) * grid.step - GAP - from.left
              ),
            };

      latest = {
        box,
        handle,
        key,
        place:
          handle === 'bar'
            ? { ...placeOf(box, grid), height: place.height }
            : placeOf(box, grid),
      };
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
        const sized = latest.place.height !== placeOf(from, grid).height;

        keep(
          arrange(tiles, grid, latest),
          handle === 'corner' && sized ? key : undefined
        );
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
  const slot = grid && target && boxOf(target, grid);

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
      {slot && (
        <li
          aria-hidden='true'
          className='absolute top-0 left-0 rounded-xl border border-dashed border-foreground/30 bg-muted/60'
          style={styleOf(
            held?.handle === 'bar' ? { ...slot, height: held.box.height } : slot
          )}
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
            onHeight={onHeight}
            onMove={(direction) => keep(shift(key, direction))}
            onPress={(event, handle) => start(event, app, handle)}
            onSize={(size) => keep(resize(tiles, grid, key, size), key)}
            place={keptPlace(app, app.place ?? place)}
            room={Math.max(roomOf(app), lifted ? held.box.height : 0)}
            shielded={pressed}
            stacked={grid.stacked}
            style={styleOf(lifted ? held.box : boxFor(app, place, grid))}
          />
        );
      })}
    </ul>
  );
}
