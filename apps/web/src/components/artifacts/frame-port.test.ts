import { openRunner } from '@/test/frame';
import type { FromFrame } from '@lab/app-kit/messages';
import { expect, test, vi } from 'vitest';

import { type FramePort, connectFrame, renderMessage } from './frame-port';

const app = `<p>foo</p><a href="https://foo.test">bar</a><script>
  const part = document.querySelector('p');

  const press = (type, screenX) =>
    part.dispatchEvent(
      new PointerEvent(type, { bubbles: true, isPrimary: true, screenX })
    );

  part.setPointerCapture = () => undefined;

  addEventListener('themechange', () => lab.send('baz'));

  addEventListener('message', ({ data }) => {
    if (data.type === 'grabbable') {
      press('pointerdown', 0);
      press('pointermove', 30);
    }

    if (data.type === 'picking') {
      part.click();
      part.click();
    }
  });

  addEventListener('load', () => {
    document.querySelector('a').click();
    lab.ask('qux').then(lab.send);
    lab.store.watch('foo', () => undefined);
    setTimeout(() => foo());
  });
</script>`;

test('Lab and a running app understand all of each other’s messages', async () => {
  const active = { hasBeenActive: true, isActive: true };

  vi.spyOn(navigator, 'userActivation', 'get').mockReturnValue(active);

  const { frame, target } = await openRunner();

  Object.defineProperty(target.navigator, 'userActivation', { value: active });

  const open = vi.spyOn(window, 'open').mockReturnValue(null);

  const calls: unknown[] = [];
  const errors: string[] = [];
  const sent: string[] = [];

  const heard = {
    blank: vi.fn<(blank: boolean) => void>(),
    grab: vi.fn<(phase: string) => void>(),
    held: vi.fn<() => void>(),
    picked: vi.fn<(path: string) => void>(),
    shown: vi.fn<() => void>(),
    size: vi.fn<(height: number) => void>(),
    tested: vi.fn<(problem: string) => void>(),
    watch: vi.fn<() => void>(),
  };

  const view = {
    dark: false,
    fill: false,
    html: app,
    past: false,
    run: 1,
    scripts: true,
    title: 'foo',
  };

  const port: FramePort = connectFrame(frame, target, {
    current: () => ({
      on: {
        call: async (method, args, live) => {
          calls.push([method, args, live]);

          return method === 'ask' ? 'quux' : null;
        },
        error: (message) => errors.push(message),
        grab: ({ phase }) => heard.grab(phase),
        held: heard.held,
        picked: ({ path }) => heard.picked(path),
        send: (text) => sent.push(text),
        settled: heard.blank,
        tested: heard.tested,
      },
      picking: true,
      test: [{ do: 'see', target: 'foo' }],
      view,
    }),
    onShown: heard.shown,
    onSize: heard.size,
    onWatch: () => {
      heard.watch();
      port.tell({ key: 'foo', type: 'saved' });
    },
  });

  await expect.poll(() => heard.tested.mock.calls).toEqual([['']]);

  port.tell({ dark: true, theme: '', type: 'theme' });
  port.tell({ title: 'bar', type: 'title' });

  await expect.poll(() => sent.toSorted()).toEqual(['baz', 'quux']);

  const titles = [...target.document.querySelectorAll('iframe')].map(
    ({ title }) => title
  );

  expect(titles).toEqual(['bar', 'bar']);

  Object.assign(view, { html: '<script>foo()</script>', run: 2 });
  port.tell(renderMessage(view));

  await expect.poll(() => heard.tested.mock.calls).toEqual([[''], ['']]);

  port.close();

  const missing = 'Uncaught ReferenceError: foo is not defined';

  expect({
    call: calls,
    error: errors,
    grab: heard.grab.mock.calls,
    held: heard.held.mock.calls,
    open: open.mock.calls,
    picked: heard.picked.mock.calls,
    send: sent.toSorted(),
    settled: heard.blank.mock.calls,
    shown: heard.shown.mock.calls,
    size: heard.size.mock.calls.length > 0,
    tested: heard.tested.mock.calls,
    watch: heard.watch.mock.calls,
  } satisfies Record<Exclude<FromFrame['type'], 'ready'>, unknown>).toEqual({
    call: [
      ['ask', { prompt: 'qux' }, true],
      ['store.get', { key: 'foo' }, true],
      ['store.get', { key: 'foo' }, true],
    ],
    error: [missing, missing],
    grab: [['start'], ['move']],
    held: [[]],
    open: [['https://foo.test', '_blank', 'noopener,noreferrer']],
    picked: [['p']],
    send: ['baz', 'quux'],
    settled: [[false], [false]],
    shown: [[]],
    size: true,
    tested: [[''], ['']],
    watch: [[]],
  });
});
