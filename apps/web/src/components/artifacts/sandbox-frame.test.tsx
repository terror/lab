import { setStorageUser } from '@/lib/storage';
import { captureFrame } from '@/test/helpers';
import bridge from '@lab/app-kit/bridge.js?raw';
import grabber from '@lab/app-kit/grabber.js?raw';
import lab from '@lab/app-kit/lab.js?raw';
import picker from '@lab/app-kit/picker.js?raw';
import runner from '@lab/app-kit/runner.js?raw';
import sources from '@lab/app-kit/source.js?raw';
import store from '@lab/app-kit/store.js?raw';
import { callScript, scriptElement } from '@lab/app-kit/template';
import tester from '@lab/app-kit/tester.js?raw';
import type { AppTestStep } from '@lab/protocol/app-test';
import { LazyMotion, domAnimation } from 'motion/react';
import { expect, onTestFinished, test, vi } from 'vitest';
import { render } from 'vitest-browser-react';

import { SandboxFrame } from './sandbox-frame';

test('generated content runs in an isolated, offline frame', async () => {
  const screen = await render(<SandboxFrame html='foo' title='bar' />);

  const frame = screen.getByTitle('bar').element();

  expect({
    allow: frame.getAttribute('allow'),
    referrer: frame.getAttribute('referrerpolicy'),
    sandbox: frame.getAttribute('sandbox'),
    src: frame.getAttribute('src'),
  }).toEqual({
    allow: '',
    referrer: 'no-referrer',
    sandbox: 'allow-scripts allow-forms',
    src: '/frame',
  });
});

function frames(...titles: string[]) {
  return titles.map((title) => (
    <SandboxFrame key={title} html='' title={title} />
  ));
}

test('an app opens again when it moves in a list, and closes when it leaves its frame', async () => {
  const stop = new AbortController();

  onTestFinished(() => stop.abort());

  const load = vi.fn<() => void>();

  document.addEventListener('load', load, {
    capture: true,
    signal: stop.signal,
  });

  const screen = await render(frames('foo', 'bar'));

  await expect.poll(() => load.mock.calls.length).toBe(2);

  await screen.rerender(frames('bar', 'foo'));

  await expect.poll(() => load.mock.calls.length).toBe(3);

  const leaving = screen.getByTitle('bar').element();

  leaving.setAttribute('src', '/frame?bar');

  await expect.poll(() => leaving.isConnected).toBe(false);

  expect(
    [...screen.container.children].map(
      (child) => child.getAttribute('title') ?? child.textContent
    )
  ).toEqual(['This preview tried to leave its frame and was closed.', 'foo']);
});

test('a theme switch restyles a frame without rendering its app again', async () => {
  const ports = captureFrame();

  await render(<SandboxFrame html='foo' title='bar' />);

  await expect.poll(() => ports.length).toBe(1);

  const schemes: unknown[] = [];

  const [port] = ports;

  port?.addEventListener('message', ({ data }) =>
    schemes.push([
      data.type,
      /color-scheme:(\w+)/.exec(data.html ?? data.theme)?.[1],
    ])
  );
  port?.start();
  port?.postMessage({ type: 'ready' });

  await expect.poll(() => schemes).toEqual([['render', 'light']]);

  document.documentElement.classList.add('dark');

  await expect
    .poll(() => schemes)
    .toEqual([
      ['render', 'light'],
      ['theme', 'dark'],
    ]);

  document.documentElement.classList.remove('dark');
});

test('a new title renames a frame without rendering its app again', async () => {
  const ports = captureFrame();

  const screen = await render(<SandboxFrame html='foo' title='bar' />);

  await expect.poll(() => ports.length).toBe(1);

  const titles: unknown[] = [];

  const [port] = ports;

  port?.addEventListener('message', ({ data }) =>
    titles.push([data.type, data.title])
  );
  port?.start();
  port?.postMessage({ type: 'ready' });

  await expect.poll(() => titles).toEqual([['render', 'bar']]);

  await screen.rerender(<SandboxFrame html='foo' title='baz' />);

  await expect
    .poll(() => titles)
    .toEqual([
      ['render', 'bar'],
      ['title', 'baz'],
    ]);
});

test('calls from the frame get the handler’s answer or its error', async () => {
  const ports = captureFrame();

  await render(
    <SandboxFrame
      html='foo'
      onCall={async (method, args, active) => {
        if (method === 'bar' && active) {
          return args;
        }

        throw new Error('baz');
      }}
      title='qux'
    />
  );

  await expect.poll(() => ports.length).toBe(1);

  const replies: unknown[] = [];

  const [port] = ports;

  port?.addEventListener('message', ({ data }) => replies.push(data));
  port?.start();
  port?.postMessage({
    active: true,
    args: 'foo',
    id: 1,
    method: 'bar',
    type: 'call',
  });
  port?.postMessage({
    active: true,
    args: 'foo',
    id: 2,
    method: 'qux',
    type: 'call',
  });

  await expect
    .poll(() => replies)
    .toEqual([
      { id: 1, type: 'reply', value: 'foo' },
      { error: 'baz', id: 2, type: 'reply' },
    ]);
});

test('an app that watches its data hears about saves until it closes', async () => {
  const ports = captureFrame();

  const stop = vi.fn<() => void>();

  const screen = await render(
    <SandboxFrame
      html='foo'
      onWatch={(onSaved) => {
        onSaved('bar');

        return stop;
      }}
      title='baz'
    />
  );

  await expect.poll(() => ports.length).toBe(1);

  const heard: unknown[] = [];

  const [port] = ports;

  port?.addEventListener('message', ({ data }) => heard.push(data));
  port?.start();
  port?.postMessage({ type: 'watch' });

  await expect.poll(() => heard).toEqual([{ key: 'bar', type: 'saved' }]);

  await screen.unmount();

  expect(stop).toHaveBeenCalledTimes(1);
});

test('an app glides to its height the first time it opens', async () => {
  onTestFinished(setStorageUser('foo'));

  const ports = captureFrame();

  const screen = await render(
    <LazyMotion features={domAnimation}>
      <SandboxFrame html='foo' place='bar' title='baz' />
    </LazyMotion>
  );

  const frame = screen.getByTitle('baz').element();

  const height = () => Number.parseFloat(getComputedStyle(frame).height);

  const heights = [height()];

  const observer = new MutationObserver(() => heights.push(height()));

  observer.observe(frame, { attributeFilter: ['style'] });

  await expect.poll(() => ports.length).toBe(1);

  ports[0]?.postMessage({ height: 500, type: 'size' });

  await expect.poll(height).toBe(500);

  expect({
    first: heights[0],
    gliding: heights.some((each) => each > 48 && each < 500),
  }).toEqual({ first: 48, gliding: true });
});

test('an app opens again at the height it had, hidden until it is drawn', async () => {
  onTestFinished(setStorageUser('foo'));

  const ports = captureFrame();

  const open = async () => {
    const screen = await render(
      <LazyMotion features={domAnimation}>
        <SandboxFrame html='foo' place='bar' title='baz' />
      </LazyMotion>
    );

    const frame = screen.getByTitle('baz').element();

    const state = () => ({
      height: frame instanceof HTMLElement && frame.style.height,
      waiting: frame.hasAttribute('data-waiting'),
    });

    const opened = state();

    await expect.poll(() => ports.length).toBe(1);

    const port = ports.pop();

    return { opened, port, screen, state };
  };

  const first = await open();

  first.port?.postMessage({ height: 500, type: 'size' });

  await expect.poll(first.state).toEqual({ height: '500px', waiting: false });

  await expect
    .poll(() => localStorage.getItem('lab:foo:app-heights'))
    .toBe('{"bar":500}');

  await first.screen.unmount();

  const second = await open();

  second.port?.postMessage({ type: 'shown' });

  await expect.poll(second.state).toEqual({ height: '500px', waiting: false });

  expect([first.opened, second.opened]).toEqual([
    { height: '48px', waiting: true },
    { height: '500px', waiting: true },
  ]);
});

function settled(html: string) {
  const frame = document.createElement('iframe');

  onTestFinished(() => frame.remove());

  const blank = new Promise((resolve) => {
    window.addEventListener('message', ({ data, source }) => {
      if (source === frame.contentWindow && data.type === 'settled') {
        resolve(data.blank);
      }
    });
  });

  frame.srcdoc = `<script>${lab}${sources}${store}${picker}${bridge}startBridge({ messageLength: 1, settledMs: 500 })</script>${html}`;
  document.body.append(frame);

  return blank;
}

const canvas = (script: string, style = '') =>
  `<p>foo</p><canvas id='bar' style='${style}'></canvas><script>const context = bar.getContext('2d');${script}</script>`;

test('an app says whether it drew anything', async () => {
  expect(
    await Promise.all(
      [
        '',
        '<div hidden>foo</div>',
        '<p>foo</p>',
        '<button></button>',
        canvas(''),
        canvas('context.fillRect(0, 0, 9, 9)'),
        canvas('context.fillRect(0, 0, 9, 9)', 'height: 0'),
        "<canvas id='bar'></canvas>",
      ].map(settled)
    )
  ).toEqual([true, true, false, false, true, false, true, false]);
});

async function connectRunner(port: MessagePort) {
  const frame = document.createElement('iframe');

  onTestFinished(() => frame.remove());

  const run = callScript([runner], 'startRunner', {
    bridge: scriptElement(
      callScript([lab, sources, store, picker, bridge], 'startBridge', {
        messageLength: 1,
        settledMs: 0,
      })
    ),
    errorLength: 100,
    messageLength: 1,
    prefetch: '',
  });

  frame.srcdoc = `<iframe id='a'></iframe><iframe id='b'></iframe>${scriptElement(run)}`;

  const opened = new Promise((resolve) => {
    frame.addEventListener('load', resolve, { once: true });
  });

  document.body.append(frame);

  await opened;

  frame.contentDocument?.defaultView?.postMessage(
    { type: 'lab:connect' },
    '*',
    [port]
  );
}

test('a version that breaks as it loads leaves the last one that worked in place', async () => {
  const { port1, port2 } = new MessageChannel();

  const heard: unknown[] = [];

  port1.addEventListener('message', ({ data }) => {
    if (data.type !== 'size') {
      heard.push(data.message ?? data.type);
    }
  });
  port1.start();

  await connectRunner(port2);

  const load = async (html: string, keep = true) => {
    heard.length = 0;

    port1.postMessage({ html, keep, type: 'render' });

    await expect.poll(() => heard.at(-1)).toBe('settled');

    return [...heard];
  };

  const broken = '<script>foo()</script>';
  const error = 'Uncaught ReferenceError: foo is not defined';

  expect([
    await load('foo', false),
    await load(broken),
    await load(broken),
    await load('bar'),
    await load(broken),
    await load('baz'),
    await load(broken, false),
  ]).toEqual([
    ['ready', 'shown', 'settled'],
    [error, 'shown', 'settled'],
    [error, 'shown', 'settled'],
    ['shown', 'settled'],
    [error, 'held', 'settled'],
    ['shown', 'settled'],
    [error, 'shown', 'settled'],
  ]);
});

test('an error from the version being replaced is not blamed on the new one', async () => {
  const ports = captureFrame();

  const heard: string[] = [];

  const app = (html: string, version: number) => (
    <SandboxFrame
      html={html}
      onError={() => heard.push(`error ${version}`)}
      onSettled={() => heard.push(`settled ${version}`)}
      title='foo'
    />
  );

  const screen = await render(
    app("<script>setInterval(() => { throw 'bar' })</script>", 1)
  );

  await expect.poll(() => ports.length).toBe(1);

  await connectRunner(ports[0]!);

  await expect.poll(() => heard).toContain('error 1');

  await screen.rerender(app('baz', 2));

  await expect.poll(() => heard).toContain('settled 2');

  expect(heard.filter((each) => each.endsWith('2'))).toEqual(['settled 2']);
});

test('a link in an app asks Lab to open it', async () => {
  const outer = document.createElement('iframe');

  onTestFinished(() => outer.remove());

  document.body.append(outer);

  const place = outer.contentWindow;
  const frame = document.createElement('iframe');

  const run = callScript([lab, sources, store, picker, bridge], 'startBridge', {
    messageLength: 1,
    settledMs: 0,
  });

  frame.srcdoc = `${scriptElement(run)}<a href='https://foo.test/?a=1&amp;b=2'><b>foo</b></a>`;

  const opened: unknown[] = [];

  place?.addEventListener('message', ({ data }) => {
    if (data.type === 'open') {
      opened.push(data.url);
    }
  });

  const loaded = new Promise((resolve) => {
    frame.addEventListener('load', resolve, { once: true });
  });

  outer.contentDocument?.body.append(frame);

  await loaded;

  frame.contentDocument?.querySelector('b')?.click();

  await expect.poll(() => opened).toEqual(['https://foo.test/?a=1&b=2']);
});

function press(target: Element | null | undefined, pointerType: string) {
  target?.dispatchEvent(
    new PointerEvent('pointerdown', { bubbles: true, pointerType })
  );
}

test('tapping a field with small text in an app doesn’t make phones zoom in', async () => {
  const frame = document.createElement('iframe');

  onTestFinished(() => frame.remove());

  const run = callScript([lab, sources, store, picker, bridge], 'startBridge', {
    messageLength: 1,
    settledMs: 0,
  });

  frame.srcdoc = `${scriptElement(run)}<style>input{font-size:14px}</style><label><b>foo</b><input></label><input style="font-size:20px"><input>`;

  const loaded = new Promise((resolve) => {
    frame.addEventListener('load', resolve, { once: true });
  });

  document.body.append(frame);

  await loaded;

  const page = frame.contentDocument;

  const fields = [...(page?.querySelectorAll('input') ?? [])];

  press(page?.querySelector('b'), 'touch');
  press(fields[1], 'touch');
  press(fields[2], 'mouse');

  expect(fields.map((field) => getComputedStyle(field).fontSize)).toEqual([
    '16px',
    '20px',
    '14px',
  ]);
});

test('Lab opens only the links written in an app', async () => {
  const ports = captureFrame();

  const open = vi.spyOn(window, 'open').mockReturnValue(null);

  vi.spyOn(navigator, 'userActivation', 'get').mockReturnValue({
    hasBeenActive: true,
    isActive: true,
  });

  await render(
    <SandboxFrame
      html='<a href="https://foo.test/?a=1&amp;b=2">foo</a><a href="http://bar.test">bar</a>'
      title='baz'
    />
  );

  await expect.poll(() => ports.length).toBe(1);

  const [port] = ports;

  port?.start();

  for (const url of [
    'https://foo.test/?a=1&b=2',
    'https://foo.test/',
    'http://bar.test',
  ]) {
    port?.postMessage({ type: 'open', url });
  }

  port?.postMessage({ type: 'watch' });

  await expect
    .poll(() => open.mock.calls)
    .toEqual([['https://foo.test/?a=1&b=2', '_blank', 'noopener,noreferrer']]);
});

test('an app is tested step by step until one goes wrong', async () => {
  const frame = document.createElement('iframe');

  onTestFinished(() => frame.remove());

  frame.srcdoc = `<script>${picker}${tester}</script>
    <form onsubmit="event.preventDefault(); list.append(foo.value); foo.value = ''">
      <label>Foo <input id="foo"></label>
      <button>Add</button>
    </form>
    <button disabled>Bar</button>
    <p onclick="list.replaceChildren()">Clear</p>
    <form onsubmit="event.preventDefault(); list.append('garply')">
      <textarea aria-label="Grault"></textarea>
    </form>
    <p id="list"></p>`;

  const opened = new Promise((resolve) => {
    frame.addEventListener('load', resolve, { once: true });
  });

  document.body.append(frame);

  await opened;

  const { startTest } = frame.contentWindow as Window & {
    startTest: (steps: AppTestStep[]) => Promise<string>;
  };

  const add: AppTestStep[] = [
    { do: 'type', target: 'foo', text: 'baz' },
    { do: 'click', target: 'add' },
    { do: 'see', target: 'baz' },
  ];

  expect(
    await startTest([
      ...add,
      { do: 'type', target: 'foo', text: 'qux' },
      { do: 'press', target: 'Enter' },
      { do: 'see', target: 'bazqux' },
      { do: 'click', target: 'Clear' },
      { do: 'gone', target: 'baz' },
      { do: 'type', target: 'grault', text: 'baz' },
      { do: 'press', target: 'Enter' },
      { do: 'gone', target: 'garply' },
    ])
  ).toBe('');

  expect([
    await startTest([{ do: 'click', target: 'Bar' }]),
    await startTest([...add, { do: 'gone', target: 'baz' }]),
    await startTest([
      { do: 'type', target: 'foo', text: 'corge' },
      { do: 'see', target: 'corge' },
    ]),
    await startTest([{ do: 'click', target: 'corge' }]),
    await startTest([{ do: 'type', target: 'corge', text: 'baz' }]),
  ]).toEqual([
    'Step 1 of the test, click “Bar”: it is disabled.',
    'Step 4 of the test, gone “baz”: it is still on the screen.',
    'Step 2 of the test, see “corge”: it is not on the screen.',
    'Step 1 of the test, click “corge”: nothing to click is called that. It shows “Foo”, “Add”, “Bar”, “Clear”, “Grault”.',
    'Step 1 of the test, type “corge”: no field is called that. It shows “Foo”, “Grault”.',
  ]);
});

test('an app is grabbed by holding it or dragging what it does not use', async () => {
  const frame = document.createElement('iframe');

  onTestFinished(() => frame.remove());

  const sent: { phase: string; touch: boolean }[] = [];
  const used = vi.fn<() => void>();

  frame.srcdoc = `<script>${grabber}</script><p>foo</p><button>bar</button><input>`;

  const opened = new Promise((resolve) => {
    frame.addEventListener('load', resolve, { once: true });
  });

  document.body.append(frame);

  await opened;

  const content = frame.contentWindow as Window &
    typeof globalThis & {
      startGrabber: (send: (grab: (typeof sent)[number]) => void) => void;
    };

  content.startGrabber((grab) => sent.push(grab));

  const phases = async (
    selector: string,
    pointerType: 'mouse' | 'touch',
    wait: number
  ) => {
    const element = content.document.querySelector<HTMLElement>(selector);

    const point = (type: string, screenX: number) =>
      element?.dispatchEvent(
        new content.PointerEvent(type, {
          bubbles: true,
          isPrimary: true,
          pointerId: 1,
          pointerType,
          screenX,
        })
      );

    if (element) {
      element.setPointerCapture = () => undefined;
      element.addEventListener('click', used, { once: true });
    }

    sent.length = 0;
    point('pointerdown', 0);
    await new Promise((resolve) => {
      setTimeout(resolve, wait);
    });
    point('pointermove', 30);
    point('pointerup', 30);
    element?.click();

    return sent.map(({ phase }) => phase);
  };

  const all = ['start', 'move', 'drop'];

  expect({
    button: await phases('button', 'mouse', 0),
    field: await phases('input', 'touch', 400),
    held: await phases('button', 'touch', 400),
    scrolled: await phases('p', 'touch', 0),
    text: await phases('p', 'mouse', 0),
    used: used.mock.calls.length,
  }).toEqual({
    button: [],
    field: [],
    held: all,
    scrolled: [],
    text: all,
    used: 3,
  });
});

test('pointing at a part of an app picks it without using it', async () => {
  const frame = document.createElement('iframe');

  onTestFinished(() => frame.remove());

  const picked = vi.fn<(part: unknown) => void>();
  const used = vi.fn<() => void>();

  frame.srcdoc = `<script>${picker}</script><main class='bar baz'><button id='qux'><svg><path></path></svg> foo  bar </button><canvas></canvas></main>`;

  const opened = new Promise((resolve) => {
    frame.addEventListener('load', resolve, { once: true });
  });

  document.body.append(frame);

  await opened;

  const content = frame.contentWindow as Window & {
    createPicker: (
      pick: (part: unknown) => void,
      length: number
    ) => (on: boolean) => void;
  };

  const setPicking = content.createPicker(picked, 5);

  const button = content.document.querySelector('button');

  button?.addEventListener('click', used);
  button?.click();

  for (const selector of ['button', 'canvas']) {
    setPicking(true);

    content.document.querySelector<HTMLElement>(selector)?.click();
  }

  button?.click();

  expect({
    left: content.document.documentElement.children.length,
    picked: picked.mock.calls,
    used: used.mock.calls.length,
  }).toEqual({
    left: 2,
    picked: [
      [
        {
          html: '<button id="qux"><svg></svg> foo bar </button>',
          label: '“foo b…”',
          path: 'main.bar.baz > button#qux',
        },
      ],
      [
        {
          html: '<canvas></canvas>',
          label: 'a chart',
          path: 'main.bar.baz > canvas',
        },
      ],
    ],
    used: 2,
  });
});
