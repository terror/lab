import { SLOP, takesTouch, touchTaker } from './swipe';

const FRICTION = 0.998;

const LONGEST_FRAME = 50;

const REST_MS = 80;

const SLOWEST = 0.02;

const SWIPE_MS = 150;

type Drag = {
  at: number;
  began: { at: number; x: number; y: number };
  decided: boolean;
  id: number;
  list?: Element;
  position: number;
  velocity: number;
  y: number;
};

let drag: Drag | undefined;
let frame = 0;
let open = false;

function placesCaret(event: TouchEvent, began: Drag['began']) {
  return (
    document.getSelection()?.type === 'Range' ||
    (event.target === document.activeElement &&
      event.timeStamp - began.at > SWIPE_MS)
  );
}

function scroll(list: Element, to: number) {
  const position = Math.min(
    Math.max(to, 0),
    list.scrollHeight - list.clientHeight
  );

  list.scrollTop = position;

  return position;
}

function coast(list: Element, from: number, speed: number) {
  let last = performance.now();
  let position = from;
  let velocity = speed;

  const step = (now: number) => {
    if (Math.abs(list.scrollTop - position) > 2) {
      return;
    }

    const elapsed = Math.min(Math.max(now - last, 0), LONGEST_FRAME);
    const next = position + velocity * elapsed;

    last = now;
    position = scroll(list, next);
    velocity *= FRICTION ** elapsed;

    if (position === next && Math.abs(velocity) > SLOWEST) {
      frame = requestAnimationFrame(step);
    }
  };

  frame = requestAnimationFrame(step);
}

function start({ timeStamp: at, touches }: TouchEvent) {
  const [touch] = touches;

  cancelAnimationFrame(frame);

  drag =
    touch && touches.length === 1
      ? {
          at,
          began: { at, x: touch.clientX, y: touch.clientY },
          decided: false,
          id: touch.identifier,
          position: 0,
          velocity: 0,
          y: touch.clientY,
        }
      : undefined;
}

function move(event: TouchEvent) {
  const touch = [...event.changedTouches].find(
    ({ identifier }) => identifier === drag?.id
  );

  if (!drag || !touch) {
    return;
  }

  if (!drag.decided) {
    const across = touch.clientX - drag.began.x;
    const down = touch.clientY - drag.began.y;
    const upright = Math.abs(down) >= Math.abs(across);

    const taker = upright
      ? touchTaker(event.target, down > 0 ? 'down' : 'up')
      : touchTaker(event.target, across > 0 ? 'right' : 'left');

    if (
      !event.cancelable ||
      placesCaret(event, drag.began) ||
      (taker && (!upright || takesTouch(taker, 'y')))
    ) {
      drag = undefined;

      return;
    }

    if (Math.max(Math.abs(across), Math.abs(down)) >= SLOP) {
      drag.decided = true;
      drag.list = taker;
      drag.position = taker?.scrollTop ?? 0;
    }
  }

  event.preventDefault();

  if (drag.list) {
    const distance = drag.y - touch.clientY;
    const elapsed = Math.max(event.timeStamp - drag.at, 1);

    drag.position = scroll(drag.list, drag.position + distance);
    drag.velocity = (drag.velocity + distance / elapsed) / 2;
  }

  drag.at = event.timeStamp;
  drag.y = touch.clientY;
}

function end(event: TouchEvent) {
  const ended = drag;

  if (event.touches.length > 0) {
    return;
  }

  drag = undefined;

  if (!open) {
    listen(false);
  }

  if (!ended?.decided) {
    return;
  }

  if (event.cancelable) {
    event.preventDefault();
  }

  if (
    ended.list &&
    event.type === 'touchend' &&
    event.timeStamp - ended.at < REST_MS
  ) {
    coast(ended.list, ended.position, ended.velocity);
  }
}

function listen(on: boolean) {
  const change = on
    ? document.addEventListener.bind(document)
    : document.removeEventListener.bind(document);

  change('touchstart', start as EventListener, { passive: true });
  change('touchmove', move as EventListener, { passive: false });
  change('touchend', end as EventListener, { passive: false });
  change('touchcancel', end as EventListener, { passive: false });
}

export function scrollForKeyboard(keyboard: boolean) {
  open = keyboard;

  if (open || !drag) {
    listen(open);
  }
}
