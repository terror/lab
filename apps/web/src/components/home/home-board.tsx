import { keptHeights } from '@/components/artifacts/frame-height';
import type { Grab } from '@/components/artifacts/sandbox-frame';
import { Button } from '@/components/ui/button';
import { type HomeApp, homeKey, useArrangeHome } from '@/lib/data/home-apps';
import { tick } from '@/lib/feel/tick';
import { cn } from '@/lib/utils';
import {
  type PointerEvent as ReactPointerEvent,
  useCallback,
  useEffect,
  useRef,
  useState,
} from 'react';

import { useArea } from './home-area';
import { type Drag, startDrag } from './home-drag';
import {
  type Heights,
  contentHeight,
  fitKey,
  hugged,
  isStretchy,
  roomOf,
  sizesFor,
  spotFor,
  tilesOf,
} from './home-fit';
import {
  type Area,
  type Direction,
  type Edge,
  type Guide,
  type Held,
  type Places,
  type Point,
  type Rect,
  SMALLEST,
  type Size,
  arrange,
  isSame,
  nudge,
  pullEdge,
  resist,
  settle,
  snap,
  snapSize,
} from './home-layout';
import { HomeTile } from './home-tile';

const directions = ['left', 'right', 'up', 'down'] as const;

const RESIZED = 8;

function clamp(value: number, least: number, most: number) {
  return Math.min(Math.max(value, least), most);
}

type Lift = Held & {
  at: Rect;
  guides: readonly Guide[];
  room?: number;
};

type Gesture = { how: 'grab' | 'press'; lift?: Lift };

function carry(
  key: string,
  from: Rect,
  by: Point,
  others: readonly Rect[] | undefined,
  area: Area
): Lift {
  const at = { ...from, x: from.x + by.x, y: from.y + by.y };

  const { guides, rect } = others
    ? snap(at, others, area)
    : { guides: [], rect: at };

  return {
    at: area.phone ? at : rect,
    guides,
    key,
    rect,
    yields: !area.phone,
  };
}

function stretch(
  key: string,
  from: Rect,
  by: Point,
  others: readonly Rect[] | undefined,
  area: Area,
  edge: Edge,
  tallest: number
): Lift {
  const height = from.height + edge.y * by.y;
  const width = from.width + edge.x * by.x;
  const shortest = Math.min(SMALLEST.height, from.height);

  const widest =
    edge.x < 0 ? from.x + from.width - area.left : area.right - from.x;

  const wanted = pullEdge(from, edge, {
    height: clamp(height, shortest, tallest),
    width: clamp(width, SMALLEST.width, widest),
  });

  const { guides, rect } = others
    ? snapSize(wanted, edge, others, area)
    : { guides: [], rect: wanted };

  const beyond = pullEdge(from, edge, {
    height: resist(height, shortest, tallest),
    width: resist(width, SMALLEST.width, widest),
  });

  return {
    at: pullEdge(from, edge, {
      height: height === wanted.height ? rect.height : beyond.height,
      width: width === wanted.width && !area.phone ? rect.width : beyond.width,
    }),
    guides,
    key,
    rect,
    yields: false,
  };
}

function guideStyle({ at, axis, from, to }: Guide) {
  return axis === 'x'
    ? { height: to - from, translate: `${at}px ${from}px`, width: 1 }
    : { height: 1, translate: `${from}px ${at}px`, width: to - from };
}

export function HomeBoard({
  apps,
  leaving,
}: {
  apps: HomeApp[];
  leaving: boolean;
}) {
  const { area, board } = useArea();
  const [heights, setHeights] = useState<Heights>(keptHeights);
  const [gesture, setGesture] = useState<Gesture>();
  const heightsNow = useRef(heights);
  const [arranging, setArranging] = useState(false);
  const grabbing = useRef<Drag>(undefined);
  const dragged = useRef(false);
  const save = useArrangeHome();

  const onHeight = useCallback((place: string, height: number) => {
    if (heightsNow.current[place] !== height) {
      heightsNow.current = { ...heightsNow.current, [place]: height };
      setHeights(heightsNow.current);
    }
  }, []);

  const lift = gesture?.lift;
  const pressed = gesture?.how;

  const tiles = area ? tilesOf(apps, area, heights) : [];
  const places: Places = area ? settle(tiles, area, lift) : new Map();

  const keep = (changes: Places, sized?: { height: number; key: string }) => {
    if (!area || changes.size === 0) {
      return;
    }

    save.mutate({
      apps: apps.flatMap((app) => {
        const key = homeKey(app);
        const rect = changes.get(key);
        const height = key === sized?.key ? sized.height : roomOf(app, area);

        return rect ? [{ app, spot: spotFor(rect, height, area) }] : [];
      }),
      screen: area.phone ? 'phone' : 'wide',
    });
  };

  const size = (app: HomeApp, { height, width }: Size) => {
    const key = homeKey(app);
    const from = places.get(key);

    if (area && from) {
      const rect = { ...from, height: hugged(app, heights, height), width };

      keep(arrange(tiles, area, { key, rect, yields: false }), { height, key });
    }
  };

  const begin = (
    app: HomeApp,
    at: Point,
    how: Gesture['how'],
    { edge, onStart }: { edge?: Edge; onStart?: () => void } = {}
  ) => {
    const key = homeKey(app);
    const from = places.get(key);
    const frame = board.current?.closest('[data-slot=home-frame]');

    if (!area || !from || !frame) {
      return undefined;
    }

    const room = roomOf(app, area);
    const stretchy = isStretchy(app, heights, room);

    const others = [
      ...area.blocks.slice(0, 1),
      ...[...places].flatMap(([other, rect]) => (other === key ? [] : [rect])),
    ];

    let last: Rect | undefined;
    let latest: Lift | undefined;

    dragged.current = false;
    setGesture({ how });

    return startDrag(frame, at, {
      onEnd: (kept) => {
        setGesture(undefined);
        setTimeout(() => {
          dragged.current = false;
        });

        if (latest && kept) {
          const { height } = latest.rect;
          const sized = Math.abs(height - from.height) > RESIZED;

          keep(
            arrange(tiles, area, latest),
            sized ? { height, key } : undefined
          );
        }
      },
      onMove: (by, free) => {
        const near = free ? undefined : others;

        if (edge) {
          const tallest = stretchy
            ? Infinity
            : contentHeight(app, heightsNow.current);

          const sized = stretch(key, from, by, near, area, edge, tallest);

          latest = {
            ...sized,
            room: stretchy ? sized.at.height : Math.max(room, sized.at.height),
          };
        } else {
          latest = carry(key, from, by, near, area);
        }

        const landing = settle(tiles, area, latest).get(key);

        if (area.phone && last && landing && !isSame(last, landing)) {
          tick();
        }

        last = landing;
        setGesture({ how, lift: latest });
      },
      onStart: () => {
        dragged.current = true;
        onStart?.();
      },
    });
  };

  const press = (
    {
      button,
      clientX,
      clientY,
      currentTarget,
      pointerId,
      target,
    }: ReactPointerEvent,
    app: HomeApp,
    edge?: Edge
  ) => {
    if (
      button !== 0 ||
      !(target instanceof Node) ||
      !currentTarget.contains(target)
    ) {
      return;
    }

    const drag = begin(app, { x: clientX, y: clientY }, 'press', {
      edge,
      onStart: () => currentTarget.setPointerCapture(pointerId),
    });

    const stop = new AbortController();
    const { signal } = stop;

    const end = (event: PointerEvent) => {
      if (event.pointerId === pointerId) {
        stop.abort();
        drag?.end(event.type === 'pointerup');
      }
    };

    window.addEventListener(
      'pointermove',
      (event) => {
        if (event.pointerId === pointerId) {
          drag?.move(
            { x: event.clientX, y: event.clientY },
            event.altKey || event.metaKey
          );
        }
      },
      { signal }
    );
    window.addEventListener('pointerup', end, { signal });
    window.addEventListener('pointercancel', end, { signal });
  };

  const endGrab = (kept: boolean) => {
    grabbing.current?.end(kept);
    grabbing.current = undefined;
  };

  const grab = (place: string, { at, free, phase, touch }: Grab) => {
    const app = apps.find((one) => fitKey(one) === place);

    if (phase === 'start') {
      endGrab(false);
      grabbing.current = app && begin(app, at, 'grab');

      if (touch) {
        setArranging(true);
        grabbing.current?.lift();
        tick();
      }
    } else if (phase === 'move') {
      grabbing.current?.move(at, free);
    } else {
      endGrab(phase === 'drop');
    }
  };

  const grabber = useRef(grab);

  useEffect(() => {
    grabber.current = grab;
  });

  useEffect(() => () => grabbing.current?.end(false), [grabbing]);

  useEffect(() => {
    const frame = board.current?.closest('[data-slot=home-frame]');

    if (!arranging || !frame) {
      return undefined;
    }

    const stop = new AbortController();
    const { signal } = stop;

    frame.addEventListener(
      'click',
      ({ target }) => {
        if (
          target instanceof Element &&
          !target.closest('[data-slot=home-tile]')
        ) {
          setArranging(false);
        }
      },
      { signal }
    );

    window.addEventListener(
      'keydown',
      ({ key }) => {
        if (key === 'Escape') {
          setArranging(false);
        }
      },
      { signal }
    );

    return () => stop.abort();
  }, [arranging, board]);

  const bottom = Math.max(
    0,
    ...[...places.values()].map(({ height, y }) => y + height)
  );

  const landing = lift && places.get(lift.key);

  return (
    <ul
      ref={board}
      aria-label='Apps'
      className={cn(
        'relative animate-in transition-opacity duration-base fade-in',
        leaving && 'opacity-0',
        !lift && 'isolate'
      )}
      inert={leaving}
      style={{ height: bottom }}
    >
      {arranging && (
        <li className='sticky top-10 z-40 h-0'>
          <Button className='absolute right-0 bottom-1' size='sm'>
            Done
          </Button>
        </li>
      )}
      {landing && (
        <li
          aria-hidden='true'
          className='absolute top-0 left-0 rounded-xl border border-dashed border-foreground/30 bg-muted/60'
          style={{
            height: landing.height,
            translate: `${landing.x}px ${landing.y}px`,
            width: landing.width,
          }}
        />
      )}
      {area &&
        apps.map((app) => {
          const key = homeKey(app);
          const place = places.get(key);

          if (!place) {
            return null;
          }

          const lifted = lift?.key === key;
          const rect = lifted ? lift.at : place;

          return (
            <HomeTile
              key={key}
              app={app}
              arranging={arranging && !(pressed === 'grab' && lifted)}
              dragged={dragged}
              lifted={lifted}
              movesFor={() =>
                directions.filter(
                  (direction) => nudge(tiles, area, key, direction).size > 0
                )
              }
              grabber={grabber}
              onHeight={onHeight}
              onMove={(direction: Direction) =>
                keep(nudge(tiles, area, key, direction))
              }
              onPress={(event, edge) => press(event, app, edge)}
              onSize={(next) => size(app, next)}
              phone={area.phone}
              rect={rect}
              room={(lifted && lift.room) || roomOf(app, area)}
              shielded={pressed === 'press' || (pressed === 'grab' && !lifted)}
              sizes={sizesFor(area)}
            />
          );
        })}
      {lift?.guides.map((guide) => (
        <li
          key={guide.axis}
          aria-hidden='true'
          className='pointer-events-none absolute top-0 left-0 z-30 bg-primary/60'
          data-slot='home-guide'
          style={guideStyle(guide)}
        />
      ))}
    </ul>
  );
}
