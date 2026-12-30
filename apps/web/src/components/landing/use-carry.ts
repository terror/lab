import {
  type MouseEvent,
  type PointerEvent,
  type RefObject,
  useEffect,
  useRef,
} from 'react';

import { type Offset, centerOf, mouthOf } from './nudges';

const HOLD_MS = 180;

const MOUSE_SLOP = 5;

const TOUCH_SLOP = 10;

const TAP_SLOP = 8;

const LIFTED = 1.08;

const NEAR_PX = 280;

const REACH_PX = 48;

type Load = {
  button: HTMLElement;
  lifted: boolean;
  object: HTMLElement;
  startX: number;
  startY: number;
  timer: number | undefined;
  x: number;
  y: number;
};

export type Drop<Name> = {
  from: Offset;
  landed: boolean;
  name: Name;
  object: HTMLElement;
};

function lands(object: Element, flask: Element) {
  const { x, y } = centerOf(object);
  const { bottom, left, right, top } = flask.getBoundingClientRect();

  return (
    x > left - REACH_PX &&
    x < right + REACH_PX &&
    y > top - 2 * REACH_PX &&
    y < bottom + REACH_PX
  );
}

export function useCarry<Name extends string>({
  flask,
  onRelease,
}: {
  flask: RefObject<HTMLElement | null>;
  onRelease: (drop: Drop<Name>) => void;
}) {
  const load = useRef<Load>(undefined);
  const spent = useRef(false);
  const tray = useRef<HTMLFieldSetElement>(null);

  useEffect(() => {
    const element = tray.current;

    const hold = (event: TouchEvent) => {
      if (load.current?.lifted) {
        event.preventDefault();
      }
    };

    element?.addEventListener('touchmove', hold, { passive: false });

    return () => {
      window.clearTimeout(load.current?.timer);
      element?.removeEventListener('touchmove', hold);
    };
  }, []);

  function follow({ object, x, y }: Load) {
    object.style.transform = `translate(${x}px, ${y}px) scale(${LIFTED})`;

    if (flask.current) {
      const item = centerOf(object);
      const mouth = mouthOf(flask.current);
      const away = Math.hypot(item.x - mouth.x, item.y - mouth.y);

      flask.current.style.setProperty(
        '--near',
        String(Math.max(0, 1 - away / NEAR_PX))
      );
    }
  }

  function lift(held: Load) {
    held.lifted = true;
    held.button.dataset.held = '';
    spent.current = true;
    follow(held);
  }

  function putDown() {
    const held = load.current;

    window.clearTimeout(held?.timer);
    load.current = undefined;
    flask.current?.style.removeProperty('--near');

    if (held) {
      delete held.button.dataset.held;
      held.object.style.transition = 'none';
      held.object.style.transform = '';
      held.object.getBoundingClientRect();
      held.object.style.transition = '';
    }

    return held;
  }

  const handlersFor = (name: Name) => ({
    onClick: ({ currentTarget, detail }: MouseEvent<HTMLElement>) => {
      const object = currentTarget.querySelector<HTMLElement>(
        '[data-part="object"]'
      );

      const dragged = spent.current && detail > 0;

      spent.current = false;

      if (object && !dragged) {
        onRelease({
          from: { scale: 1, x: 0, y: 0 },
          landed: true,
          name,
          object,
        });
      }
    },
    onContextMenu: (event: MouseEvent<HTMLElement>) => {
      if (load.current) {
        event.preventDefault();
      }
    },
    onPointerCancel: () => {
      putDown();
    },
    onPointerDown: ({
      button,
      clientX,
      clientY,
      currentTarget,
      pointerId,
      pointerType,
    }: PointerEvent<HTMLElement>) => {
      const object = currentTarget.querySelector<HTMLElement>(
        '[data-part="object"]'
      );

      if (button !== 0 || load.current || !object) {
        return;
      }

      const held: Load = {
        button: currentTarget,
        lifted: false,
        object,
        startX: clientX,
        startY: clientY,
        timer: undefined,
        x: 0,
        y: 0,
      };

      spent.current = false;
      load.current = held;

      if (pointerType === 'touch') {
        held.timer = window.setTimeout(() => lift(held), HOLD_MS);
      } else {
        currentTarget.setPointerCapture(pointerId);
      }
    },
    onPointerMove: ({
      clientX,
      clientY,
      pointerType,
    }: PointerEvent<HTMLElement>) => {
      const held = load.current;

      if (!held) {
        return;
      }

      held.x = clientX - held.startX;
      held.y = clientY - held.startY;

      const away = Math.hypot(held.x, held.y);

      if (held.lifted) {
        follow(held);
      } else if (pointerType === 'touch' && away > TOUCH_SLOP) {
        putDown();
      } else if (pointerType !== 'touch' && away > MOUSE_SLOP) {
        lift(held);
      }
    },
    onPointerUp: () => {
      const held = load.current;

      const landed =
        held !== undefined &&
        flask.current !== null &&
        (lands(held.object, flask.current) ||
          Math.hypot(held.x, held.y) < TAP_SLOP);

      putDown();

      if (held?.lifted) {
        onRelease({
          from: { scale: LIFTED, x: held.x, y: held.y },
          landed,
          name,
          object: held.object,
        });
      }
    },
  });

  return { handlersFor, tray };
}
