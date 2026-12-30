import { runInNewContext } from 'node:vm';

import app from '../src/app';

type Listener = (event: unknown) => void;

type Lab = {
  ask: (prompt: string) => Promise<string>;
  send: (text: string) => void;
  store: {
    delete: (key: string) => Promise<void>;
    get: (key: string) => Promise<unknown>;
    set: (key: string, value: unknown) => Promise<void>;
    watch: (key: string, run: (value: unknown) => void) => () => void;
  };
};

function frame() {
  const loads: Listener[] = [];

  const received: unknown[] = [];

  return {
    addEventListener: (_type: string, listener: Listener) =>
      loads.push(listener),
    classList: { toggle: () => undefined },
    contentWindow: {
      postMessage: (message: unknown) => received.push(message),
    },
    html: '',
    loads,
    title: '',
    received,
    removeAttribute(name: string) {
      if (name === 'srcdoc') {
        this.html = '';
      }
    },
    setAttribute: () => undefined,
  };
}

export async function runner() {
  const page = await (await app.request('/frame')).text();

  const script = /<script>([^]*)<\/script>/.exec(page)?.[1] ?? '';

  const a = frame();

  const b = frame();

  const listeners: Listener[] = [];

  const navigator = { userActivation: { isActive: false } };

  const parent = {};

  const posted: unknown[] = [];

  const receivers: Listener[] = [];

  const port = {
    addEventListener: (_type: string, listener: Listener) =>
      receivers.push(listener),
    postMessage: (message: unknown) => posted.push(message),
    start: () => undefined,
  };

  const receive = (data: object) =>
    receivers.forEach((receiver) => receiver({ data }));

  let rendered = a;

  const style: { colorScheme?: string } = {};

  for (const target of [a, b]) {
    Object.defineProperty(target, 'srcdoc', {
      set: (html: string) => {
        target.html = html;
        rendered = target;
        target.loads.forEach((load) => load({}));
      },
    });
  }

  runInNewContext(script, {
    addEventListener: (_type: string, listener: Listener) =>
      listeners.push(listener),
    document: {
      documentElement: { style },
      getElementById: (id: string) => (id === 'a' ? a : b),
    },
    navigator,
    parent,
    setTimeout: (run: () => void) => run(),
  });

  const dispatch = (event: unknown) =>
    listeners.forEach((listener) => listener(event));

  dispatch({ data: { type: 'lab:connect' }, ports: [port], source: parent });

  return {
    call(data: object) {
      dispatch({
        data: { ...data, type: 'call' },
        ports: [],
        source: rendered.contentWindow,
      });
    },
    documents: () => [a.html, b.html],
    grab(data: object) {
      dispatch({
        data: { ...data, type: 'grab' },
        ports: [],
        source: rendered.contentWindow,
      });
    },
    names: () => [a.title, b.title],
    navigator,
    open(url: string) {
      dispatch({
        data: { type: 'open', url },
        ports: [],
        source: rendered.contentWindow,
      });
    },
    pick(data: object) {
      dispatch({
        data: { ...data, type: 'picked' },
        ports: [],
        source: rendered.contentWindow,
      });
    },
    picking(on: boolean) {
      receive({ on, type: 'picking' });
    },
    posted,
    received: () => rendered.received,
    rename(title: string) {
      receive({ title, type: 'title' });
    },
    render(html: string, scripts: boolean, title?: string) {
      receive({ html, scripts, title, type: 'render' });
      return rendered.html;
    },
    reply(data: object) {
      receive({ ...data, type: 'reply' });
    },
    retheme(theme: string, dark: boolean) {
      receive({ dark, theme, type: 'theme' });
    },
    save(key: string) {
      receive({ key, type: 'saved' });
    },
    scheme: () => style.colorScheme,
    send(text: string) {
      dispatch({
        data: { text, type: 'send' },
        ports: [],
        source: rendered.contentWindow,
      });
    },
    watch() {
      dispatch({
        data: { type: 'watch' },
        ports: [],
        source: rendered.contentWindow,
      });
    },
  };
}

export async function bridge(
  window: { [key: string]: unknown; lab?: Lab } = {}
) {
  const meta = '<meta http-equiv="x-dns-prefetch-control" content="off">';

  const script =
    new RegExp(`^${meta}<script>([^]*)</script>foo$`).exec(
      (await runner()).render('foo', true)
    )?.[1] ?? '';

  const listeners: Listener[] = [];

  const posted: unknown[] = [];

  const parent = { postMessage: (message: unknown) => posted.push(message) };

  runInNewContext(script, {
    addEventListener: (type: string, listener: Listener) =>
      type === 'message' && listeners.push(listener),
    document: { documentElement: {} },
    HTMLCanvasElement: { prototype: {} },
    parent,
    ResizeObserver: class {
      observe() {}
    },
    window,
  });

  return {
    lab: window.lab,
    posted,
    reply: (data: object) =>
      listeners.forEach((listener) =>
        listener({ data: { ...data, type: 'reply' }, source: parent })
      ),
    save: (key: string) =>
      listeners.forEach((listener) =>
        listener({ data: { key, type: 'saved' }, source: parent })
      ),
  };
}
