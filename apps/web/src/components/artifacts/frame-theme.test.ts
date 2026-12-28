import '@/index.css';
import { contrast } from '@/foundations/contrast';
import theme from '@/styles/theme.css?raw';
import { emulateTouch } from '@/test/helpers';
import { APP_KIT, appClasses, appColors, appVariables } from '@lab/app-kit/kit';
import kit from '@lab/app-kit/kit.css?raw';
import { expect, onTestFinished, test } from 'vitest';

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

test('every class and variable an app is told about exists', () => {
  const page = framed('', { dark: false, fill: true, kit: APP_KIT });

  expect({
    classes: Object.keys(appClasses).filter(
      (name) => !kit.includes(`.${name}`)
    ),
    variables: appVariables.filter((name) => !page.includes(`${name}:`)),
  }).toEqual({ classes: [], variables: [] });
});

test('every app color reads as text on every surface in both themes', () => {
  const failing = ['light', 'dark'].flatMap((name) => {
    const root = document.createElement('div');

    root.className = name;
    document.body.append(root);

    const style = getComputedStyle(root);

    const pairs = appColors.flatMap((color) =>
      ['background', 'card', 'muted'].map((surface) => ({
        pair: `${name} ${color} on ${surface}`,
        ratio: contrast(
          style.getPropertyValue(color),
          style.getPropertyValue(`--${surface}`)
        ),
      }))
    );

    root.remove();

    return pairs.filter(({ ratio }) => ratio < 4.5);
  });

  expect({ count: theme.match(/--chart-\d: #/g)?.length, failing }).toEqual({
    count: 12,
    failing: [],
  });
});

test('only an app made with the kit gets its styles and icons', () => {
  const html = '<i data-lucide="check"></i>';

  const content = (version?: number) =>
    framed(html, { dark: false, fill: true, kit: version });

  expect(
    [content(), content(APP_KIT)].map((page) => ({
      card: page.includes('.card'),
      icons: page.includes('/frame/vendor/icons.js'),
    }))
  ).toEqual([
    { card: false, icons: false },
    { card: true, icons: true },
  ]);
});

async function loadFrame(html: string) {
  const frame = document.createElement('iframe');

  const loaded = new Promise((resolve) => {
    frame.addEventListener('load', resolve);
  });

  frame.srcdoc = framed(html, { dark: false, fill: true, kit: APP_KIT });

  frame.style.pointerEvents = 'none';

  document.body.append(frame);

  onTestFinished(() => frame.remove());

  await loaded;

  return frame;
}

test('a submit input looks like a button of the same class', async () => {
  const frame = await loadFrame(
    ['danger', 'primary']
      .map(
        (name) =>
          `<button class="${name}">foo</button><input type="submit" class="${name}">`
      )
      .join('')
  );

  const [danger, dangerInput, primary, primaryInput] = [
    ...(frame.contentDocument?.querySelectorAll('button, input') ?? []),
  ].map((control) => getComputedStyle(control).backgroundColor);

  expect([dangerInput, primaryInput]).toEqual([danger, primary]);
});

test('a text area keeps its height on touch screens', async () => {
  await emulateTouch();

  const frame = await loadFrame('<button>foo</button><textarea></textarea>');

  expect(
    [
      ...(frame.contentDocument?.querySelectorAll('button, textarea') ?? []),
    ].map((control) => getComputedStyle(control).minHeight)
  ).toEqual(['40px', '72px']);
});
