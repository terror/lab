import type { Performer, Stage } from '@/scenes/scene';

export const stage = {
  box: { height: 40, left: 100, top: 200, width: 200 },
  height: 400,
  ink: (token: string) => token,
  width: 400,
} satisfies Stage;

export function run(
  performer: Pick<Performer, 'step'>,
  seconds: number,
  on: Stage = stage
) {
  for (let step = 0; step < seconds * 10; step++) {
    performer.step(0.1, on);
  }
}

export function painted(performer: Performer, on: Stage = stage) {
  const rects = new Array<{
    bottom: number;
    ink: string;
    left: number;
    top: number;
    width: number;
  }>();

  const rect = (left: number, top: number, width: number, height: number) =>
    rects.push({
      bottom: top + height,
      ink: context.fillStyle,
      left,
      top,
      width,
    });

  const context = {
    beginPath: () => undefined,
    fill: () => undefined,
    fillRect: rect,
    fillStyle: '',
    globalAlpha: 1,
    rect,
  };

  performer.draw(context as unknown as CanvasRenderingContext2D, on);

  return rects;
}
