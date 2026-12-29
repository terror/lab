import { swipe } from '@/test/helpers';
import { expect, onTestFinished, test } from 'vitest';

import { type Direction, watchSwipe } from './swipe';

type Point = [x: number, y: number, at: number];

function follow({
  direction = 'right',
  end,
  html = '<p>foo</p>',
  points,
  prepare,
  rest = 0,
}: {
  direction?: Direction;
  end?: 'touchcancel' | 'touchend';
  html?: string;
  points: Point[];
  prepare?: (target: Element) => void;
  rest?: number;
}) {
  const root = document.createElement('div');

  root.innerHTML = html;
  document.body.append(root);

  const seen = new Array<boolean | number | string>();

  const stop = watchSwipe(root, {
    direction,
    onEnd: (completed) => seen.push(completed),
    onMove: (progress) => seen.push(progress),
    onStart: () => seen.push('start'),
    size: () => 100,
  });

  onTestFinished(() => {
    stop();
    root.remove();
  });

  const target = root.querySelector('p')!;

  prepare?.(target);

  swipe(target, points, end).finish(points.at(-1)![2] + rest);

  return seen;
}

test('a swipe follows the finger and finishes by distance or speed', () => {
  expect({
    cancelled: follow({
      end: 'touchcancel',
      points: [
        [0, 0, 0],
        [86, 0, 1000],
      ],
    }),
    far: follow({
      points: [
        [0, 0, 0],
        [66, 0, 1000],
      ],
      rest: 200,
    }),
    fast: follow({
      points: [
        [0, 0, 0],
        [26, 0, 10],
      ],
    }),
    flungBack: follow({
      points: [
        [0, 0, 0],
        [86, 0, 1000],
        [66, 0, 1010],
      ],
    }),
    near: follow({
      points: [
        [0, 0, 0],
        [26, 0, 10],
      ],
      rest: 200,
    }),
  }).toEqual({
    cancelled: ['start', 0.8, false],
    far: ['start', 0.6, true],
    fast: ['start', 0.2, true],
    flungBack: ['start', 0.8, 0.6, false],
    near: ['start', 0.2, false],
  });
});

function scroller(style: string) {
  return `<div style="height: 50px; overflow: auto; width: 50px"><p style="${style}">foo</p></div>`;
}

test('a swipe leaves other gestures alone', () => {
  const right: Point[] = [
    [0, 0, 0],
    [50, 0, 10],
  ];

  expect({
    left: follow({
      points: [
        [50, 0, 0],
        [0, 0, 10],
      ],
    }),
    scrolledAcross: follow({
      html: scroller('width: 500px'),
      points: right,
      prepare: (target) => target.parentElement!.scrollTo(20, 0),
    }),
    scrolledDown: follow({
      direction: 'down',
      html: scroller('height: 500px'),
      points: [
        [0, 0, 0],
        [0, 50, 10],
      ],
      prepare: (target) => target.parentElement!.scrollTo(0, 20),
    }),
    selecting: follow({
      points: right,
      prepare: (target) => {
        document.getSelection()?.selectAllChildren(target);

        onTestFinished(() => document.getSelection()?.removeAllRanges());
      },
    }),
    vertical: follow({
      points: [
        [0, 0, 0],
        [10, 50, 10],
      ],
    }),
  }).toEqual({
    left: [],
    scrolledAcross: [],
    scrolledDown: [],
    selecting: [],
    vertical: [],
  });
});

test('a swipe leaves controls that handle touch alone', () => {
  expect(
    ['auto', 'none', 'pan-x', 'pan-y'].map(
      (touchAction) =>
        follow({
          html: `<p style="touch-action: ${touchAction}">foo</p>`,
          points: [
            [0, 0, 0],
            [50, 0, 10],
          ],
        }).length > 0
    )
  ).toEqual([true, false, true, false]);
});
