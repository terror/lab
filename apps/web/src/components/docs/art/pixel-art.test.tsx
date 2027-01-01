import '@/index.css';
import { expect, test } from 'vitest';
import { render } from 'vitest-browser-react';

import { Figure } from './pixel-art';

const labels = [
  { name: 'Packages', width: 34, x: 134, y: 12 },
  { name: 'GitHub', width: 34, x: 134, y: 25 },
  { name: 'Other sites', width: 34, x: 134, y: 38 },
];

function box(element?: Element | null) {
  const { bottom, right, top, width } = element?.getBoundingClientRect() ?? {
    bottom: 0,
    right: 0,
    top: 0,
    width: 0,
  };

  return {
    bottom: Math.round(bottom),
    right: Math.round(right),
    top: Math.round(top),
    width: Math.round(width),
  };
}

async function figureIn(column: number) {
  const screen = await render(
    <div style={{ width: column }}>
      <Figure columns={168} draw={() => undefined} labels={labels} rows={60} />
    </div>
  );

  return {
    labels: () =>
      labels.map(({ name }) => box(screen.getByText(name).element())),
    picture: () => box(screen.container.querySelector('canvas')),
  };
}

test('a picture fills a phone too narrow for two pixels a square, with its labels clear of each other', async () => {
  const figure = await figureIn(327);

  await expect.poll(() => figure.picture().width).toBe(327);

  const [packages, github, sites] = figure.labels();

  expect(packages?.bottom).toBeLessThanOrEqual(github?.top ?? 0);
  expect(github?.bottom).toBeLessThanOrEqual(sites?.top ?? 0);
  expect(sites?.right).toBe(figure.picture().right);
});

test('a picture keeps whole pixels wherever two a square fit', async () => {
  const figure = await figureIn(342);

  await expect.poll(() => figure.picture().width).toBe(336);
});
