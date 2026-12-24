import '@/index.css';
import { expect, test } from 'vitest';

import { frameTheme, framed } from './frame-theme';

test('controls match Lab until an app styles them itself', async () => {
  const frame = document.createElement('iframe');

  frame.srcdoc = framed(
    '<style>.foo{border-radius:0;background:rgb(1,2,3)}</style><button>bar</button><button class="foo">baz</button><i style="color:var(--spark-blue)"></i>',
    { dark: false, fill: false }
  );

  const loaded = new Promise((resolve) => {
    frame.addEventListener('load', resolve);
  });

  document.body.append(frame);

  await loaded;

  const styles = [
    ...(frame.contentDocument?.querySelectorAll('button, i') ?? []),
  ].map((element) => {
    const { backgroundColor, borderRadius, color } = getComputedStyle(element);

    return { backgroundColor, borderRadius, color };
  });

  expect(styles).toEqual([
    {
      backgroundColor: 'rgba(0, 0, 0, 0)',
      borderRadius: '8px',
      color: 'oklch(0.145 0 0)',
    },
    {
      backgroundColor: 'rgb(1, 2, 3)',
      borderRadius: '0px',
      color: 'oklch(0.145 0 0)',
    },
    {
      backgroundColor: 'rgba(0, 0, 0, 0)',
      borderRadius: '0px',
      color: 'rgb(77, 154, 191)',
    },
  ]);

  frame.remove();
});

test('viewport heights become fixed only where the frame grows with its app', () => {
  const html = '<p style="height:100vh;min-height:calc(50dvh - 1px)">1vh</p>';

  const content = (fill: boolean) =>
    framed(html, { dark: false, fill }).split('</style>').at(-1);

  expect([content(false), content(true)]).toEqual([
    '<p style="height:560px;min-height:calc(280px - 1px)">1vh</p>',
    html,
  ]);
});

test('an app’s controls become variables it can use', () => {
  const html = `<script type="application/json" id="lab-tweaks">${JSON.stringify(
    [
      { label: 'Foo', name: 'foo', type: 'color', value: 0 },
      {
        label: 'Bar',
        max: 9,
        min: 1,
        name: 'bar',
        type: 'range',
        unit: 'px',
        value: 5,
      },
    ]
  )}</script>`;

  const variables = (tweaks?: Record<string, number>) =>
    frameTheme(html, { dark: false, tweaks }).match(/--tweak-[^;]+/g);

  expect([variables(), variables({ bar: 7, foo: 3 })]).toEqual([
    ['--tweak-foo:var(--primary)', '--tweak-bar:5px'],
    ['--tweak-foo:var(--chart-3)', '--tweak-bar:7px'],
  ]);
});
