import '@/index.css';
import { expect, test } from 'vitest';

import { transitionTypes } from './page-transition';

function place(path: string) {
  const { pathname, searchParams } = new URL(path, location.origin);

  return {
    pathname,
    search: { section: searchParams.get('section') ?? undefined },
  };
}

function types(from: string | undefined, to: string, covered = false) {
  const fromLocation = from === undefined ? undefined : place(from);
  const toLocation = place(to);

  return transitionTypes(
    {
      fromLocation,
      pathChanged: fromLocation?.pathname !== toLocation.pathname,
      toLocation,
    },
    covered
  );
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
    types('/c/1', '/c/2'),
    types('/', '/c/1'),
    types('/c/1', '/library'),
    types('/c/1', '/settings'),
    types('/', '/welcome'),
    types('/settings', '/library'),
    types('/settings?section=foo', '/settings?section=foo'),
    types('/settings?section=foo', '/settings?section=bar'),
    types('/c/1', '/c/2', true),
    types('/c/1', '/settings', true),
    types('/settings?section=foo', '/settings?section=bar', true),
  ]).toEqual([
    false,
    false,
    ['page'],
    ['chat'],
    ['page'],
    ['screen'],
    ['screen'],
    ['screen'],
    false,
    ['page'],
    false,
    ['cover'],
    false,
  ]);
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
