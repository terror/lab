import '@/index.css';
import { expect, test } from 'vitest';

import { transitionTypes } from './page-transition';

function types(from: string | undefined, to: string) {
  return transitionTypes({
    fromLocation: from === undefined ? undefined : { pathname: from },
    pathChanged: from !== to,
    toLocation: { pathname: to },
  });
}

function page() {
  const element = document.createElement('button');

  element.className = 'view-page fixed inset-0';

  return element;
}

test('each move between pages gets one kind of transition', () => {
  expect([
    types(undefined, '/'),
    types('/c/1', '/c/1'),
    types('/', '/c/1'),
    types('/c/1', '/library'),
    types('/c/1', '/settings'),
    types('/settings', '/library'),
  ]).toEqual([false, false, ['chat'], ['page'], ['screen'], ['screen']]);
});

test('the page you leave fades over a new page that already takes clicks', async ({
  onTestFinished,
}) => {
  const from = page();
  const to = page();

  onTestFinished(() => to.remove());

  document.body.append(from);

  await Promise.all(from.getAnimations().map(({ finished }) => finished));

  const transition = document.startViewTransition(() => from.replaceWith(to));

  await transition.ready;

  const fading = document.getAnimations().flatMap(({ effect }) => {
    const pseudo =
      effect instanceof KeyframeEffect ? effect.pseudoElement : null;

    return pseudo?.startsWith('::view-transition') ? [pseudo] : [];
  });

  expect({ fading, hit: document.elementFromPoint(9, 9) === to }).toEqual({
    fading: ['::view-transition-old(page)'],
    hit: true,
  });

  await transition.finished;
});
