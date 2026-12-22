import '@/index.css';
import { expect, test } from 'vitest';

import { themed } from './frame-theme';

test('controls match Lab until an app styles them itself', async () => {
  const frame = document.createElement('iframe');

  frame.srcdoc = themed(
    '<style>.foo{border-radius:0;background:rgb(1,2,3)}</style><button>bar</button><button class="foo">baz</button><i style="color:var(--spark-blue)"></i>',
    false
  );

  const loaded = new Promise((resolve) => {
    frame.addEventListener('load', resolve);
  });

  document.body.append(frame);

  await loaded;

  const styles = [
    ...(frame.contentDocument?.querySelectorAll('button, i') ?? []),
  ].map((element) => {
    const { backgroundColor, borderRadius, color } = getComputedStyle(element);

    return { backgroundColor, borderRadius, color };
  });

  expect(styles).toEqual([
    {
      backgroundColor: 'rgba(0, 0, 0, 0)',
      borderRadius: '8px',
      color: 'oklch(0.145 0 0)',
    },
    {
      backgroundColor: 'rgb(1, 2, 3)',
      borderRadius: '0px',
      color: 'oklch(0.145 0 0)',
    },
    {
      backgroundColor: 'rgba(0, 0, 0, 0)',
      borderRadius: '0px',
      color: 'rgb(77, 154, 191)',
    },
  ]);

  frame.remove();
});
