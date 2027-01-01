import { EXTENSION_ANCESTORS } from '@lab/protocol/extension';
import { expect, mock, test } from 'bun:test';

import { browserShell } from './browser';
import { createHost } from './host';
import { panelShell } from './panel';

const [origin = ''] = EXTENSION_ANCESTORS;

function openIn(ancestor?: string) {
  const parent = { postMessage: mock() };

  const target = Object.assign(new EventTarget(), {
    location: { ancestorOrigins: ancestor === undefined ? [] : [ancestor] },
    parent,
  }) as unknown as Window;

  return {
    host: createHost(() => panelShell(target) ?? browserShell),
    parent,
    send: (data: unknown, from = origin, source: unknown = parent) =>
      target.dispatchEvent(
        Object.assign(new Event('message'), { data, origin: from, source })
      ),
  };
}

function canShow(ancestor?: string) {
  return openIn(ancestor).host.can('place.show');
}

test('only Lab’s own extension gets a panel', () => {
  expect([origin, 'https://example.com', undefined].map(canShow)).toEqual([
    true,
    false,
    false,
  ]);
});

test('the panel hears where Lab is', async () => {
  const { host, parent } = openIn(origin);

  const place = { dark: true, path: '/', signedIn: true };

  await host.call('place.show', place);

  expect(parent.postMessage.mock.calls).toEqual([[place, origin]]);
});

test('files only arrive from the panel itself', () => {
  const { host, send } = openIn(origin);

  const added = { files: [new File(['foo'], 'bar.md')], source: 'https://a.b' };

  const listener = mock();

  const stop = host.on('files.added', listener);

  send(added, 'https://example.com');
  send(added, origin, {});
  send({ foo: 'bar' });
  send(added);

  stop();

  send(added);

  expect(listener.mock.calls).toEqual([[added]]);
});
