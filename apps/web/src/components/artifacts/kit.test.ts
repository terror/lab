import '@/index.css';
import { contrast } from '@/foundations/contrast';
import theme from '@/styles/theme.css?raw';
import { emulateTouch } from '@/test/helpers';
import {
  APP_KIT,
  appClassNames,
  appColors,
  appVariables,
} from '@lab/server/app-kit';
import { expect, onTestFinished, test } from 'vitest';

import { framed } from './frame-theme';
import kit from './kit.css?raw';

test('every class and variable an app is told about exists', () => {
  const page = framed('', { dark: false, fill: true, kit: APP_KIT });

  expect({
    classes: appClassNames.filter((name) => !kit.includes(`.${name}`)),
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

  document.body.append(frame);

  onTestFinished(() => frame.remove());

  await loaded;

  await Promise.all(
    (frame.contentDocument?.getAnimations() ?? []).map(
      ({ finished }) => finished
    )
  );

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
