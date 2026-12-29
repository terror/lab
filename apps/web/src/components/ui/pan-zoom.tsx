import { IconButton } from '@/components/ui/icon-button';
import { cn } from '@/lib/utils';
import { Scan, ZoomIn, ZoomOut } from 'lucide-react';
import * as React from 'react';

import {
  type Point,
  type Size,
  type View,
  atLimit,
  fit,
  fittedHeight,
  pan,
  settle,
  zoomAt,
} from './pan-zoom-view';

const STEP = 1.4;

const NUDGE = 48;

const LINE = 16;

const WHEEL_LIMIT = 30;

const WHEEL_SPEED = 0.01;

const arrows: Partial<Record<string, Point>> = {
  ArrowDown: { x: 0, y: -NUDGE },
  ArrowLeft: { x: NUDGE, y: 0 },
  ArrowRight: { x: -NUDGE, y: 0 },
  ArrowUp: { x: 0, y: NUDGE },
};

type GestureEvent = MouseEvent & { scale: number };

function wheelDelta({ deltaMode, deltaX, deltaY }: WheelEvent): Point {
  const unit = deltaMode === WheelEvent.DOM_DELTA_PIXEL ? 1 : LINE;

  return { x: deltaX * unit, y: deltaY * unit };
}

function distance(a: Point, b: Point) {
  return Math.max(1, Math.hypot(a.x - b.x, a.y - b.y));
}

function useSize(ref: React.RefObject<HTMLElement | null>) {
  const [size, setSize] = React.useState<Size>();

  React.useLayoutEffect(() => {
    const element = ref.current;

    if (!element) {
      return undefined;
    }

    const measure = () =>
      setSize({ height: element.clientHeight, width: element.clientWidth });

    measure();

    const observer = new ResizeObserver(measure);

    observer.observe(element);

    return () => observer.disconnect();
  }, [ref]);

  return size;
}

function PanZoom({
  actions,
  bare = false,
  children,
  className,
  content,
  fill = false,
  label,
}: {
  actions?: React.ReactNode;
  bare?: boolean;
  children: React.ReactNode;
  className?: string;
  content: Size;
  fill?: boolean;
  label: string;
}) {
  const root = React.useRef<HTMLDivElement>(null);
  const surface = React.useRef<HTMLDivElement>(null);
  const pointers = React.useRef(new Map<number, Point>());
  const measured = useSize(root);
  const [moved, setMoved] = React.useState<View>();
  const [animated, setAnimated] = React.useState(false);

  const width = measured?.width ?? 0;
  const height = fill ? (measured?.height ?? 0) : fittedHeight(content, width);

  const frame = { height, width, ...(bare && { edge: 0, top: 0 }) };
  const home = fit(content, frame);
  const view = moved ? settle(moved, content, frame) : home;
  const zoomed = view.scale > home.scale;
  const resting = bare ? 'pan-x pan-y' : 'pan-y';
  const touchAction = zoomed || (fill && !bare) ? 'none' : resting;

  const change = (next: (view: View) => View, animate = false) => {
    setAnimated(animate);

    setMoved((current) => {
      const settled = settle(next(current ?? home), content, frame);

      return settled.scale > home.scale ? settled : undefined;
    });
  };

  const reset = () => change(() => home, true);

  const step = (factor: number) =>
    change(
      (current) => zoomAt(current, { x: width / 2, y: height / 2 }, factor),
      true
    );

  const locate = ({
    clientX,
    clientY,
  }: {
    clientX: number;
    clientY: number;
  }) => {
    const box = surface.current?.getBoundingClientRect();

    return { x: clientX - (box?.left ?? 0), y: clientY - (box?.top ?? 0) };
  };

  const onWheel = React.useEffectEvent((event: WheelEvent) => {
    const { x, y } = wheelDelta(event);

    if (event.ctrlKey || event.metaKey) {
      event.preventDefault();

      const delta = Math.max(-WHEEL_LIMIT, Math.min(WHEEL_LIMIT, y));
      const point = locate(event);

      change((current) =>
        zoomAt(current, point, Math.exp(-delta * WHEEL_SPEED))
      );
    } else if (fill) {
      event.preventDefault();
      change((current) => pan(current, { x: -x, y: -y }));
    }
  });

  const onGesture = React.useEffectEvent(
    (event: GestureEvent, factor: number) => {
      event.preventDefault();

      if (pointers.current.size > 0) {
        return;
      }

      const point = locate(event);

      change((current) => zoomAt(current, point, factor));
    }
  );

  React.useEffect(() => {
    const element = surface.current;

    if (!element) {
      return undefined;
    }

    let scale = 1;

    const wheel = (event: WheelEvent) => onWheel(event);

    const start = (event: Event) => {
      event.preventDefault();
      scale = 1;
    };

    const gesture = (event: Event) => {
      const pinch = event as GestureEvent;

      onGesture(pinch, pinch.scale / scale);
      scale = pinch.scale;
    };

    const hold = (event: TouchEvent) => {
      if (event.touches.length > 1 && event.cancelable) {
        event.preventDefault();
      }
    };

    element.addEventListener('touchmove', hold, { passive: false });
    element.addEventListener('wheel', wheel, { passive: false });
    element.addEventListener('gesturestart', start);
    element.addEventListener('gesturechange', gesture);

    return () => {
      element.removeEventListener('touchmove', hold);
      element.removeEventListener('wheel', wheel);
      element.removeEventListener('gesturestart', start);
      element.removeEventListener('gesturechange', gesture);
    };
  }, []);

  const onPointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) {
      return;
    }

    event.currentTarget.setPointerCapture(event.pointerId);
    pointers.current.set(event.pointerId, locate(event));
  };

  const onPointerMove = (event: React.PointerEvent) => {
    const before = pointers.current.get(event.pointerId);

    if (!before) {
      return;
    }

    const now = locate(event);

    const other = [...pointers.current].find(
      ([id]) => id !== event.pointerId
    )?.[1];

    pointers.current.set(event.pointerId, now);

    const by = { x: now.x - before.x, y: now.y - before.y };

    if (!other) {
      change((current) => pan(current, by));
      return;
    }

    const middle = { x: (now.x + other.x) / 2, y: (now.y + other.y) / 2 };

    change((current) =>
      zoomAt(
        pan(current, { x: by.x / 2, y: by.y / 2 }),
        middle,
        distance(now, other) / distance(before, other)
      )
    );
  };

  const onPointerEnd = (event: React.PointerEvent) => {
    pointers.current.delete(event.pointerId);
  };

  const onKeyDown = (event: React.KeyboardEvent) => {
    if (event.altKey || event.ctrlKey || event.metaKey) {
      return;
    }

    const arrow = arrows[event.key];

    if (arrow && zoomed) {
      change((current) => pan(current, arrow), true);
    } else if (event.key === '+' || event.key === '=') {
      step(STEP);
    } else if (event.key === '-') {
      step(1 / STEP);
    } else if (event.key === '0') {
      reset();
    } else {
      return;
    }

    event.preventDefault();
  };

  return (
    <div
      ref={root}
      className={cn('group/pan-zoom relative overflow-hidden', className)}
      data-slot='pan-zoom'
      style={fill ? undefined : { height }}
    >
      <div
        ref={surface}
        aria-label={label}
        className={cn(
          'absolute inset-0 rounded-[inherit] focus-ring-inset select-none',
          zoomed && 'cursor-grab active:cursor-grabbing'
        )}
        data-slot='pan-zoom-surface'
        onDoubleClick={(event) => {
          if (zoomed) {
            reset();
          } else {
            const point = locate(event);

            change((current) => zoomAt(current, point, STEP * STEP), true);
          }
        }}
        onKeyDown={onKeyDown}
        onPointerCancel={onPointerEnd}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerEnd}
        role='group'
        style={{ touchAction }}
        tabIndex={0}
      >
        <div
          className={cn(
            'absolute top-0 left-0 origin-top-left',
            animated &&
              'transition-transform duration-base motion-reduce:transition-none'
          )}
          data-slot='pan-zoom-content'
          style={{
            ...content,
            transform: `translate(${view.x}px, ${view.y}px) scale(${view.scale})`,
          }}
        >
          {children}
        </div>
      </div>
      <div
        className={cn(
          'absolute top-2 right-2 flex items-center gap-0.5 rounded-control bg-popover',
          bare && 'hidden',
          !fill &&
            'hover-reveal group-focus-within/pan-zoom:opacity-100 group-hover/pan-zoom:opacity-100'
        )}
      >
        <IconButton
          disabled={!zoomed}
          label='Zoom out'
          onClick={() => step(1 / STEP)}
          size='icon-sm'
        >
          <ZoomOut aria-hidden='true' />
        </IconButton>
        <IconButton
          disabled={atLimit(view)}
          label='Zoom in'
          onClick={() => step(STEP)}
          size='icon-sm'
        >
          <ZoomIn aria-hidden='true' />
        </IconButton>
        <IconButton
          disabled={!zoomed}
          label='Fit'
          onClick={reset}
          size='icon-sm'
        >
          <Scan aria-hidden='true' />
        </IconButton>
        {actions}
      </div>
    </div>
  );
}

export { PanZoom };
