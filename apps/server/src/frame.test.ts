import { chartTheme, iconScript } from '@lab/app-kit/scripts';
import { EXTENSION_ANCESTORS } from '@lab/protocol/extension';
import { expect, test } from 'bun:test';

import { bridge, runner } from '../test/frame';
import app from './app';
import { framePaths } from './frame';

test('the frame runner is sandboxed, offline, and only framed by Lab and its extension', async () => {
  const response = await app.request('/frame');

  expect({
    allowlist: response.headers.get('connection-allowlist'),
    dnsPrefetch: response.headers.get('x-dns-prefetch-control'),
    frameOptions: response.headers.get('x-frame-options'),
    permissions: response.headers.get('permissions-policy'),
    policy: response.headers.get('content-security-policy'),
    referrer: response.headers.get('referrer-policy'),
    status: response.status,
  }).toEqual({
    allowlist: '("http://localhost:3000/frame/vendor/*")',
    dnsPrefetch: 'off',
    frameOptions: null,
    permissions:
      'camera=(), microphone=(), geolocation=(), payment=(), usb=(), display-capture=(), clipboard-read=(), clipboard-write=()',
    policy: `sandbox allow-scripts allow-forms; default-src 'none'; script-src 'unsafe-inline' 'unsafe-eval' http://localhost:3000/frame/vendor/; style-src 'unsafe-inline'; img-src data: blob:; media-src data: blob:; font-src data:; connect-src 'none'; webrtc 'block'; form-action 'none'; base-uri 'none'; object-src 'none'; frame-ancestors http://localhost:3000 ${EXTENSION_ANCESTORS.join(' ')}`,
    referrer: 'no-referrer',
    status: 200,
  });
});

test('the frame serves its libraries with Lab’s chart theme and icons', async () => {
  const libraries = await Promise.all(
    ['chart.js', 'd3.js', 'icons.js', 'foo.js'].map(async (name) => {
      const response = await app.request(`/frame/vendor/${name}`);

      return { body: await response.text(), status: response.status };
    })
  );

  expect({
    chart: libraries[0]?.body.endsWith(chartTheme),
    icons: libraries[2]?.body,
    statuses: libraries.map(({ status }) => status),
  }).toEqual({
    chart: true,
    icons: iconScript,
    statuses: [200, 200, 200, 404],
  });
});

test('the frame runner relays a send only during user activation in its content', async () => {
  const frame = await runner();

  frame.render('foo', true);
  frame.send('bar');
  frame.navigator.userActivation.isActive = true;
  frame.send('baz');

  expect(frame.posted).toEqual([
    { type: 'ready' },
    { type: 'shown' },
    { text: 'baz', type: 'send' },
  ]);
});

test('the frame runner relays a link only during user activation in its content', async () => {
  const frame = await runner();

  frame.render('foo', true);
  frame.open('bar');
  frame.navigator.userActivation.isActive = true;
  frame.open('baz');

  expect(frame.posted).toEqual([
    { type: 'ready' },
    { type: 'shown' },
    { type: 'open', url: 'baz' },
  ]);
});

test('the frame runner relays a picked part once, and only while someone is picking', async () => {
  const frame = await runner();

  const part = { html: 'foo', label: 'bar', path: 'baz' };

  frame.render('foo', true);
  frame.navigator.userActivation.isActive = true;
  frame.pick(part);
  frame.picking(true);
  frame.pick({ ...part, html: 1 });
  frame.pick(part);
  frame.pick(part);

  expect({ posted: frame.posted, received: frame.received() }).toEqual({
    posted: [{ type: 'ready' }, { type: 'shown' }, { ...part, type: 'picked' }],
    received: [{ on: true, type: 'picking' }],
  });
});

test('the frame runner relays how an app is dragged', async () => {
  const frame = await runner();

  const grab = { left: 1, phase: 'start', top: 2, touch: true, x: 3, y: 4 };

  frame.render('foo', true);
  frame.grab({ ...grab, phase: 'foo' });
  frame.grab({ ...grab, x: 'foo' });
  frame.grab(grab);

  expect(frame.posted).toEqual([
    { type: 'ready' },
    { type: 'shown' },
    { ...grab, free: false, type: 'grab' },
  ]);
});

test('the frame runner relays calls and returns each reply to the frame that called', async () => {
  const frame = await runner();

  frame.render('foo', true);
  frame.call({ args: 'bar', id: 7, method: 'baz' });
  frame.render('foo', true);
  frame.render('foo', true);
  frame.navigator.userActivation.isActive = true;
  frame.call({ args: 'qux', id: 7, method: 'baz' });
  frame.reply({ id: 1, value: 'stale' });
  frame.reply({ id: 2, value: 'quux' });
  frame.reply({ id: 2, value: 'again' });

  expect({ posted: frame.posted, received: frame.received() }).toEqual({
    posted: [
      { type: 'ready' },
      { type: 'shown' },
      { active: false, args: 'bar', id: 1, method: 'baz', type: 'call' },
      { type: 'shown' },
      { type: 'shown' },
      { active: true, args: 'qux', id: 2, method: 'baz', type: 'call' },
    ],
    received: [{ error: undefined, id: 7, type: 'reply', value: 'quux' }],
  });
});

test('the frame runner passes a new theme to its content without rendering again', async () => {
  const frame = await runner();

  frame.render('foo', false);
  frame.retheme('bar', true);

  expect({ received: frame.received(), scheme: frame.scheme() }).toEqual({
    received: [{ theme: 'bar', type: 'theme' }],
    scheme: 'dark',
  });
});

test('the frame runner tells its content what was saved once it watches', async () => {
  const frame = await runner();

  frame.render('foo', true);
  frame.watch();
  frame.save('bar');

  expect({ posted: frame.posted, received: frame.received() }).toEqual({
    posted: [{ type: 'ready' }, { type: 'shown' }, { type: 'watch' }],
    received: [{ key: 'bar', type: 'saved' }],
  });
});

test('frame content reads a value it watches again when it is saved elsewhere', async () => {
  const { lab, posted, reply, save } = await bridge();

  const values: unknown[] = [];

  lab?.store.watch('foo', (value) => values.push(value));

  reply({ id: 1, value: '1' });

  await Bun.sleep(0);

  save('foo');
  save('bar');
  reply({ id: 2, value: '2' });

  await Bun.sleep(0);

  expect({ posted, values }).toEqual({
    posted: [
      { type: 'watch' },
      { args: { key: 'foo' }, id: 1, method: 'store.get', type: 'call' },
      { args: { key: 'foo' }, id: 2, method: 'store.get', type: 'call' },
    ],
    values: [1, 2],
  });
});

test('the frame runner unloads the content it replaces', async () => {
  const frame = await runner();

  frame.render('foo', false);
  frame.render('bar', false);

  expect(frame.documents()).toEqual([
    '<meta http-equiv="x-dns-prefetch-control" content="off">bar',
    '',
  ]);
});

test('the frame runner names its content after the frame Lab shows it in', async () => {
  const frame = await runner();

  frame.render('foo', false, 'bar');
  frame.render('foo', false, 'baz');

  expect(frame.names()).toEqual(['baz', 'bar']);
});

test('the frame runner renames its content without rendering again', async () => {
  const frame = await runner();

  frame.render('foo', false, 'bar');
  frame.rename('baz');

  expect({ names: frame.names(), posted: frame.posted }).toEqual({
    names: ['baz', 'baz'],
    posted: [{ type: 'ready' }, { type: 'shown' }],
  });
});

test('frame content reaches Lab only through messages to its runner', async () => {
  const { lab, posted, reply } = await bridge();

  const saved = lab?.store.set('foo', { bar: 1 });
  const loaded = lab?.store.get('foo');
  const failed = lab?.store
    .delete('foo')
    .catch((error: Error) => error.message);
  const answered = lab?.ask('qux');

  lab?.send('foo');

  reply({ id: 1 });
  reply({ id: 2, value: '{"bar":1}' });
  reply({ error: 'baz', id: 3 });
  reply({ id: 4, value: 'quux' });

  expect({
    answered: await answered,
    failed: await failed,
    loaded: await loaded,
    posted,
    saved: await saved,
  }).toEqual({
    answered: 'quux',
    failed: 'baz',
    loaded: { bar: 1 },
    posted: [
      {
        args: { key: 'foo', value: '{"bar":1}' },
        id: 1,
        method: 'store.set',
        type: 'call',
      },
      { args: { key: 'foo' }, id: 2, method: 'store.get', type: 'call' },
      { args: { key: 'foo' }, id: 3, method: 'store.delete', type: 'call' },
      { args: { prompt: 'qux' }, id: 4, method: 'ask', type: 'call' },
      { text: 'foo', type: 'send' },
    ],
    saved: undefined,
  });
});

test('frame content turns off DNS prefetching and loses WebRTC before it runs', async () => {
  const meta = '<meta http-equiv="x-dns-prefetch-control" content="off">';

  const content = { RTCPeerConnection: 'bar', webkitRTCPeerConnection: 'baz' };

  await bridge(content);

  expect({
    content: Object.keys(content),
    rendered: (await runner()).render('foo', false),
  }).toEqual({ content: ['lab'], rendered: `${meta}foo` });
});

test('the frame serves its libraries to sandboxed content', async () => {
  const response = await app.request('/frame/vendor/chart.js');

  const missing = await app.request('/frame/vendor/toString');

  expect({
    missing: missing.status,
    policy: response.headers.get('cross-origin-resource-policy'),
    type: response.headers.get('content-type'),
  }).toEqual({
    missing: 404,
    policy: 'cross-origin',
    type: 'text/javascript; charset=utf-8',
  });
});

test('the frame and its libraries are compressed for a browser that takes gzip', async () => {
  const paths = [...framePaths];

  const sent = await Promise.all(
    paths.map(async (path) => {
      const plain = await app.request(path);

      const packed = await app.request(path, {
        headers: { 'accept-encoding': 'gzip, br' },
      });

      const unpacked = Buffer.from(Bun.gunzipSync(await packed.arrayBuffer()));

      return {
        encoding: packed.headers.get('content-encoding'),
        plain: plain.headers.get('content-encoding'),
        same: unpacked.equals(await plain.bytes()),
        vary: packed.headers.get('vary'),
      };
    })
  );

  expect(sent).toEqual(
    paths.map(() => ({
      encoding: 'gzip',
      plain: null,
      same: true,
      vary: 'Accept-Encoding',
    }))
  );
});

test('other paths under the frame keep Lab’s own security headers', async () => {
  const paths = [
    '/frame/',
    '/frame/foo',
    '/frame/vendor/chart.js/foo',
    '/frame/vendor/foo.js',
  ];

  const options = await Promise.all(
    paths.map(async (path) =>
      (await app.request(path)).headers.get('x-frame-options')
    )
  );

  expect(options).toEqual(['DENY', 'DENY', 'DENY', 'DENY']);
});
