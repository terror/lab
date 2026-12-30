import { roll } from '@/lib/feel/motion';

export type Offset = { scale: number; x: number; y: number };

const { easing } = roll.turn;

const lively = { composite: 'add', easing } as const;

const NEIGHBOUR_PX_PER_MS = 5;

export function centerOf(element: Element) {
  const { height, left, top, width } = element.getBoundingClientRect();

  return { x: left + width / 2, y: top + height / 2 };
}

export function mouthOf(flask: Element) {
  const { height, left, top, width } = flask.getBoundingClientRect();

  return { x: left + width / 2, y: top + height / 10 };
}

export function hop(object: Element) {
  object.animate(
    [
      { transform: 'none' },
      { offset: 0.16, transform: 'scale(1.05, 0.93)' },
      { offset: 0.46, transform: 'translateY(-14px) scale(0.97, 1.04)' },
      { offset: 0.76, transform: 'scale(1.04, 0.95)' },
      { transform: 'none' },
    ],
    { ...lively, duration: 460 }
  );
}

export function jolt(source: Element) {
  const { x } = centerOf(source);

  const objects =
    source
      .closest('[data-slot="stand"]')
      ?.querySelectorAll('[data-part="object"]') ?? [];

  for (const object of objects) {
    if (!source.contains(object)) {
      object.animate(
        [
          { transform: 'none' },
          { offset: 0.4, transform: 'translateY(-5px)' },
          { transform: 'none' },
        ],
        {
          ...lively,
          delay: 60 + Math.abs(centerOf(object).x - x) / NEIGHBOUR_PX_PER_MS,
          duration: 260,
        }
      );
    }
  }
}

export function swing(bell: Element) {
  bell.animate(
    [
      { transform: 'none' },
      { offset: 0.2, transform: 'rotate(14deg)' },
      { offset: 0.45, transform: 'rotate(-11deg)' },
      { offset: 0.7, transform: 'rotate(6deg)' },
      { transform: 'none' },
    ],
    { easing, duration: 700 }
  );
}

export function fizz(flask: Element) {
  flask
    .querySelector('[data-part="flask"]')
    ?.animate(
      [
        { transform: 'none' },
        { offset: 0.4, transform: 'scale(1.06, 0.93)' },
        { offset: 0.7, transform: 'scale(0.97, 1.04)' },
        { transform: 'none' },
      ],
      { ...lively, duration: 400 }
    );

  flask
    .querySelector('[data-part="neck"]')
    ?.animate(
      [
        { transform: 'none' },
        { offset: 0.3, transform: 'translateY(-16%)' },
        { offset: 0.62, transform: 'none' },
        { offset: 0.76, transform: 'translateY(-5%)' },
        { transform: 'none' },
      ],
      { ...lively, duration: 700 }
    );

  for (const [index, bubble] of flask
    .querySelectorAll('[data-part="bubbles"] rect')
    .entries()) {
    bubble.animate(
      [
        { opacity: 0, transform: 'translateY(2px)' },
        { offset: 0.2, opacity: 1 },
        { offset: 0.65, opacity: 1 },
        { opacity: 0, transform: 'translateY(-24px)' },
      ],
      {
        delay: index * 110,
        duration: 700,
        easing: 'cubic-bezier(0.3, 0, 0.6, 1)',
      }
    );
  }
}

function placed({ scale, x, y }: Offset) {
  return `translate(${x}px, ${y}px) scale(${scale})`;
}

export function toss(object: Element, flask: Element, from: Offset) {
  const home = centerOf(object);
  const mouth = mouthOf(flask);
  const x = mouth.x - home.x;
  const y = mouth.y - home.y;

  object.animate(
    [
      {
        easing: 'cubic-bezier(0.2, 0.6, 0.4, 1)',
        opacity: 1,
        transform: placed(from),
      },
      {
        easing: 'cubic-bezier(0.5, 0, 0.8, 0.5)',
        offset: 0.5,
        opacity: 1,
        transform: placed({
          scale: 0.9,
          x: (from.x + x) / 2,
          y: Math.min(from.y, y) - 72,
        }),
      },
      { opacity: 1, transform: placed({ scale: 0.3, x, y }) },
    ],
    { duration: 460 }
  );
}

export function giveBack(object: Element, from: Offset) {
  object.animate([{ transform: placed(from) }, { transform: 'none' }], {
    duration: 300,
    easing,
  });
}
