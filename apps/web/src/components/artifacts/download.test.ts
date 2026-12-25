import { renderHookWithQuery, stubFetch } from '@/test/helpers';
import { expect, onTestFinished, test, vi } from 'vitest';

import { standalone, useDownloadApp } from './download';

function posted(html: string) {
  const frame = document.createElement('iframe');

  onTestFinished(() => frame.remove());

  const message = new Promise((resolve) => {
    window.addEventListener('message', ({ data, source }) => {
      if (source === frame.contentWindow) {
        resolve(data);
      }
    });
  });

  frame.srcdoc = html;
  document.body.append(frame);

  return message;
}

test('a downloaded app runs on its own', async () => {
  stubFetch(() => new Response('window.foo = "</script>bar";'));

  const html = await standalone(
    '<foo>',
    `<p>baz</p><script src="/frame/vendor/chart.js"></script><script>
      lab.store.set('qux', { foo }).then(() => lab.store.get('qux')).then((saved) =>
        parent.postMessage({ saved, text: document.querySelector('p').textContent, title: document.title }, '*'));
    </script>`,
    { dark: false, kit: 1 }
  );

  expect(await posted(html)).toEqual({
    saved: { foo: '</script>bar' },
    text: 'baz',
    title: '<foo>',
  });
});

test('a downloaded app’s file is named after its title in any language', async () => {
  const names = new Array<string>();

  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
    this: HTMLAnchorElement
  ) {
    names.push(this.download);
  });

  const { result } = await renderHookWithQuery(useDownloadApp);

  await result.current.mutateAsync({ html: '', title: 'Foo: 買い物 リスト' });

  expect(names).toEqual(['foo-買い物-リスト.html']);
});

test('a downloaded app finds its saved data after changing its title', async () => {
  const html = await standalone(
    'foo',
    `<script>
      lab.store.get('bar').then(async (saved) => {
        document.title = 'baz';
        await lab.store.set('bar', 'qux');
        parent.postMessage(saved, '*');
      });
    </script>`,
    { dark: false }
  );

  expect([
    await posted(html),
    await posted(html),
    localStorage.getItem('lab:foo:bar'),
  ]).toEqual([null, 'qux', '"qux"']);
});

test('a downloaded app deletes its data and leaves out what needs Lab', async () => {
  const html = await standalone(
    'foo',
    `<script>
      (async () => {
        lab.send('bar');
        await lab.store.set('baz', 'qux');
        await lab.store.delete('baz');
        parent.postMessage({
          asked: await lab.ask('bar').catch(({ message }) => message),
          saved: await lab.store.get('baz'),
        }, '*');
      })();
    </script>`,
    { dark: false }
  );

  expect(await posted(html)).toEqual({
    asked: 'This part of the app only works in Lab.',
    saved: null,
  });
});

test('an app that can’t be downloaded says so', async () => {
  stubFetch(() => Promise.reject(new TypeError('foo')));

  await expect(
    standalone('foo', '<script src="/frame/vendor/chart.js"></script>', {
      dark: false,
    })
  ).rejects.toThrow(new Error('Couldn’t download this app. Try again.'));
});
