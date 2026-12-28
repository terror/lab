import { CELL } from '../pixels';
import type { Stage } from '../scene';

const SHALLOW = 16;
const MEDIUM = 44;
const DEEP = 72;

const DOCKED = 60;

const LAYERS = [
  { ink: 'snow-shade', tallest: Infinity },
  { ink: 'snow', tallest: 1 },
];

type Bank = {
  base: number;
  count: number;
  heightAt: (column: number) => number;
  left: number;
};

export function groundDepth(day: Date) {
  const date = day.getDate();

  switch (day.getMonth()) {
    case 11:
      return SHALLOW + ((DEEP - SHALLOW) * (date - 1)) / 30;
    case 0:
      return DEEP - ((DEEP - SHALLOW) * date) / 31;
    default:
      return MEDIUM;
  }
}

export function drawBank(
  context: CanvasRenderingContext2D,
  stage: Stage,
  { base, count, heightAt, left }: Bank
) {
  for (const { ink, tallest } of LAYERS) {
    context.fillStyle = stage.ink(ink);
    context.beginPath();

    for (let column = 0; column < count; column++) {
      const height = heightAt(column);

      context.rect(
        left + column * CELL,
        base - height * CELL,
        CELL,
        Math.min(height, tallest) * CELL
      );
    }

    context.fill();
  }
}

export function drawGround(
  context: CanvasRenderingContext2D,
  stage: Stage,
  depth: number
) {
  const { box, height, width } = stage;

  if (box && height - box.top - box.height < DOCKED) {
    return;
  }

  drawBank(context, stage, {
    base: height,
    count: Math.ceil(width / CELL),
    heightAt: (column) =>
      Math.round(
        depth / CELL + 1.3 * Math.sin(column / 17) + 0.7 * Math.sin(column / 6)
      ),
    left: 0,
  });
}
