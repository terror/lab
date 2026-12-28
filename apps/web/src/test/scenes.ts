import type { Performer, Stage } from '@/scenes/scene';

export const stage = {
  box: { height: 40, left: 100, top: 200, width: 200 },
  height: 400,
  ink: (token: string) => token,
  width: 400,
} satisfies Stage;

export function run(performer: Pick<Performer, 'step'>, seconds: number) {
  for (let step = 0; step < seconds * 10; step++) {
    performer.step(0.1, stage);
  }
}

export function painted(performer: Performer) {
  const rects = new Array<{
    bottom: number;
    ink: string;
    left: number;
    top: number;
  }>();

  const context = {
    fillRect: (left: number, top: number, _width: number, height: number) =>
      rects.push({ bottom: top + height, ink: context.fillStyle, left, top }),
    fillStyle: '',
    globalAlpha: 1,
  };

  performer.draw(context as unknown as CanvasRenderingContext2D, stage);

  return rects;
}
