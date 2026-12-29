import type { Point } from './home-layout';

const START = 4;

const EDGE = 72;

const SPEED = 9;

const BEYOND = 400;

function edgeStep(frame: Element, at: Point, down: number) {
  const { bottom, top } = frame.getBoundingClientRect();

  if (down > 0 && at.y > bottom - EDGE) {
    return SPEED;
  }

  if (down < 0 && at.y < top + EDGE) {
    return -SPEED;
  }

  return 0;
}

export type Drag = {
  end: (kept: boolean) => void;
  move: (at: Point, free: boolean) => void;
};

export function startDrag(
  frame: Element,
  from: Point,
  {
    onEnd,
    onMove,
    onStart,
  }: {
    onEnd: (kept: boolean) => void;
    onMove: (by: Point, free: boolean) => void;
    onStart: () => void;
  }
): Drag {
  const scrolled = frame.scrollTop;
  const lowest = frame.scrollHeight - frame.clientHeight + BEYOND;

  let last = { at: from, free: false };
  let moved = false;
  let timer = 0;

  const update = () =>
    onMove(
      {
        x: last.at.x - from.x,
        y: last.at.y - from.y + frame.scrollTop - scrolled,
      },
      last.free
    );

  const follow = () => {
    const step = edgeStep(frame, last.at, last.at.y - from.y);

    if (step < 0 || (step > 0 && frame.scrollTop < lowest)) {
      frame.scrollBy(0, step);
      update();
    }

    timer = requestAnimationFrame(follow);
  };

  return {
    end: (kept) => {
      cancelAnimationFrame(timer);
      onEnd(kept && moved);
    },
    move: (at, free) => {
      if (!moved && Math.hypot(at.x - from.x, at.y - from.y) < START) {
        return;
      }

      if (!moved) {
        moved = true;
        timer = requestAnimationFrame(follow);
        onStart();
      }

      last = { at, free };
      update();
    },
  };
}
