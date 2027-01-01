import '@/index.css';
import { renderWithRouter } from '@/test/helpers';
import type { Change } from '@lab/protocol/changelog';
import { expect, onTestFinished, test, vi } from 'vitest';

import { Changelog } from './changelog';

const changes: Change[] = [
  {
    date: '2026-12-02',
    description: 'Foo `bar`.',
    number: 3,
    title: 'Foo',
    video: 'data:video/mp4,',
  },
  { date: '2026-12-02', description: 'Bar.', number: 2, title: 'Bar' },
  { date: '2026-12-01', description: 'Baz.', number: 1, title: 'Baz' },
];

async function open(shown = changes, path = '/') {
  const { screen } = await renderWithRouter(
    () => <Changelog changes={shown} />,
    { path }
  );

  const flasks = () =>
    screen
      .getByRole('navigation', { name: 'Days in December 2026' })
      .getByRole('link')
      .elements()
      .map((day) => [
        day.getAttribute('aria-label'),
        day.querySelector<SVGGElement>('g:last-child')?.style.clipPath,
      ]);

  return { flasks, screen };
}

test('searching keeps the matching changes and drains the other days', async () => {
  const { flasks, screen } = await open();

  expect(flasks()).toEqual([
    ['December 1, 1 change', 'inset(42.8571% 0px 0px)'],
    ['December 2, 2 changes', 'inset(0% 0px 0px)'],
  ]);

  const search = screen.getByRole('textbox', { name: 'Search changes' });

  await search.fill('baz');

  await expect
    .element(screen.getByRole('status'))
    .toHaveTextContent('1 change');

  expect(flasks()).toEqual([
    ['December 1, 1 change', 'inset(42.8571% 0px 0px)'],
  ]);

  await search.fill('qux');

  await expect.element(screen.getByText('No matches')).toBeVisible();
});

test('links open at a day or a change', async () => {
  const places = new Set<string>();

  vi.spyOn(Element.prototype, 'scrollIntoView').mockImplementation(function (
    this: Element
  ) {
    places.add(this.id);
  });

  await open(changes, '/#2026-12-01');
  await open(changes, '/#2');

  expect([...places]).toEqual(['2026-12-01', '2']);
});

test('a video that doesn’t load can be retried', async () => {
  const { screen } = await open();

  await screen.getByRole('button', { name: 'Watch: Foo' }).click();

  await expect
    .element(screen.getByText('Couldn’t load the video.'))
    .toBeVisible();

  await screen.getByRole('button', { name: 'Retry' }).click();
  await screen.getByRole('button', { name: 'Close' }).click();

  await expect
    .element(screen.getByRole('button', { name: 'Watch: Foo' }))
    .toBeVisible();
});

async function tallVideo() {
  const canvas = document.createElement('canvas');

  canvas.width = 100;
  canvas.height = 200;

  const context = canvas.getContext('2d');
  const recorder = new MediaRecorder(canvas.captureStream());

  const recorded = new Promise<Blob>((resolve) => {
    recorder.addEventListener('dataavailable', ({ data }) => resolve(data));
  });

  recorder.start();
  context?.fillRect(0, 0, 100, 200);
  setTimeout(() => recorder.stop(), 200);

  return URL.createObjectURL(await recorded);
}

function shapeOf(screen: Awaited<ReturnType<typeof open>>['screen']) {
  const { height, width } = screen
    .getByLabelText('Foo', { exact: true })
    .element()
    .getBoundingClientRect();

  return width / height;
}

test('a video keeps its own shape', async () => {
  const video = await tallVideo();

  const { screen } = await open([
    { date: '2026-12-01', description: 'Foo.', number: 1, title: 'Foo', video },
  ]);

  await screen.getByRole('button', { name: 'Watch: Foo' }).click();

  await expect.poll(() => shapeOf(screen)).toBeCloseTo(0.5);
});

test('a video that breaks while it plays keeps its place while it loads again', async () => {
  const controller = new AbortController();

  onTestFinished(() => controller.abort());

  window.addEventListener(
    'error',
    (event) => {
      if (event.isTrusted) {
        event.stopImmediatePropagation();
      }
    },
    { capture: true, signal: controller.signal }
  );

  const { screen } = await open(changes.slice(0, 1));

  await screen.getByRole('button', { name: 'Watch: Foo' }).click();

  const before = shapeOf(screen);
  const video = screen.getByLabelText('Foo', { exact: true }).element();

  video.dispatchEvent(new Event('loadedmetadata'));
  video.dispatchEvent(new Event('error'));

  await screen.getByRole('button', { name: 'Retry' }).click();

  expect(before).toBeCloseTo(16 / 9);
  expect(shapeOf(screen)).toBeCloseTo(before);
});
