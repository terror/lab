export const SLOP = 6;

const FLICK = 0.3;

const REST_MS = 100;

const vectors = {
  down: { axis: 'y', sign: 1 },
  left: { axis: 'x', sign: -1 },
  right: { axis: 'x', sign: 1 },
  up: { axis: 'y', sign: -1 },
} as const;

export type Direction = keyof typeof vectors;

type Vector = (typeof vectors)[Direction];

type Drag = {
  at: number;
  claimed: boolean;
  distance: number;
  id: number;
  velocity: number;
  x: number;
  y: number;
};

export function takesTouch(node: Element, axis: 'x' | 'y') {
  const { touchAction } = getComputedStyle(node);

  return (
    !['auto', 'manipulation'].includes(touchAction) &&
    !touchAction.includes(`pan-${axis}`)
  );
}

function hasRoom(node: Element, { axis, sign }: Vector) {
  const { overflowX, overflowY } = getComputedStyle(node);

  const { overflow, position, room } = {
    x: {
      overflow: overflowX,
      position: node.scrollLeft,
      room: node.scrollWidth - node.clientWidth,
    },
    y: {
      overflow: overflowY,
      position: node.scrollTop,
      room: node.scrollHeight - node.clientHeight,
    },
  }[axis];

  if (!['auto', 'scroll'].includes(overflow)) {
    return false;
  }

  return sign === 1 ? position > 0 : position < room - 1;
}

export function touchTaker(
  target: EventTarget | null,
  direction: Direction,
  root: Element = document.documentElement
) {
  const vector = vectors[direction];

  let node = target instanceof Element ? target : null;

  while (node) {
    if (takesTouch(node, vector.axis) || hasRoom(node, vector)) {
      return node;
    }

    node = node === root ? null : node.parentElement;
  }

  return undefined;
}

function isFree(
  target: EventTarget | null,
  root: Element,
  direction: Direction
) {
  return (
    document.getSelection()?.type !== 'Range' &&
    !touchTaker(target, direction, root)
  );
}

export function translation(direction: Direction, amount: number) {
  const { axis, sign } = vectors[direction];

  return { axis, percent: `${sign * amount * 100}%` };
}

export function watchSwipe(
  element: HTMLElement,
  {
    direction,
    onEnd,
    onMove,
    onStart,
    reach = Infinity,
    size,
  }: {
    direction: Direction;
    onEnd: (completed: boolean) => void;
    onMove: (progress: number) => void;
    onStart?: () => void;
    reach?: number;
    size: () => number;
  }
) {
  const vector = vectors[direction];
  const controller = new AbortController();
  const { signal } = controller;

  let drag: Drag | undefined;

  const start = (event: TouchEvent) => {
    if (drag?.claimed) {
      return;
    }

    drag = undefined;

    const [touch] = event.touches;

    if (
      !touch ||
      event.touches.length > 1 ||
      !isFree(event.target, element, direction)
    ) {
      return;
    }

    drag = {
      at: event.timeStamp,
      claimed: false,
      distance: 0,
      id: touch.identifier,
      velocity: 0,
      x: touch.clientX,
      y: touch.clientY,
    };
  };

  const held = (event: TouchEvent) =>
    [...event.changedTouches].find(({ identifier }) => identifier === drag?.id);

  const move = (event: TouchEvent) => {
    const touch = held(event);

    if (!drag || !touch) {
      return;
    }

    const offset = { x: touch.clientX - drag.x, y: touch.clientY - drag.y };
    const along = offset[vector.axis] * vector.sign;

    if (!drag.claimed) {
      const across = Math.abs(offset[vector.axis === 'x' ? 'y' : 'x']);

      if (Math.max(Math.abs(along), across) < SLOP) {
        return;
      }

      if (along <= across || !event.cancelable) {
        drag = undefined;

        return;
      }

      drag.claimed = true;
      onStart?.();
    }

    event.preventDefault();

    const distance = along - SLOP;
    const elapsed = Math.max(event.timeStamp - drag.at, 1);

    drag.velocity = (drag.velocity + (distance - drag.distance) / elapsed) / 2;
    drag.distance = distance;
    drag.at = event.timeStamp;

    onMove(Math.min(Math.max(distance / size(), 0), 1));
  };

  const end = (event: TouchEvent) => {
    if (!drag || !held(event)) {
      return;
    }

    const { at, claimed, distance, velocity } = drag;

    drag = undefined;

    if (!claimed) {
      return;
    }

    if (event.type === 'touchcancel') {
      onEnd(false);

      return;
    }

    const flicked =
      event.timeStamp - at < REST_MS && Math.abs(velocity) > FLICK;

    onEnd(flicked ? velocity > 0 : distance > Math.min(size() / 2, reach));
  };

  element.addEventListener('touchstart', start, { passive: true, signal });
  element.addEventListener('touchmove', move, { passive: false, signal });
  element.addEventListener('touchend', end, { signal });
  element.addEventListener('touchcancel', end, { signal });

  return () => controller.abort();
}
