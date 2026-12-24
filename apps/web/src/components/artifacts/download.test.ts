import { stubFetch } from '@/test/helpers';
import { expect, test } from 'vitest';

import { standalone } from './download';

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

  const frame = document.createElement('iframe');

  const message = new Promise((resolve) => {
    window.addEventListener('message', ({ data, source }) => {
      if (source === frame.contentWindow) {
        resolve(data);
      }
    });
  });

  frame.srcdoc = html;
  document.body.append(frame);

  expect(await message).toEqual({
    saved: { foo: '</script>bar' },
    text: 'baz',
    title: '<foo>',
  });

  frame.remove();
});
