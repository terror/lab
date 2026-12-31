import '@/index.css';
import {
  MessageScroller,
  MessageScrollerContent,
  MessageScrollerItem,
  MessageScrollerProvider,
  MessageScrollerViewport,
} from '@/components/ui/message-scroller';
import { useRef } from 'react';
import { expect, test } from 'vitest';
import { render } from 'vitest-browser-react';

import { useKeepPlace } from './keep-place';

const paragraphs = Array.from({ length: 40 }, (_, index) => `foo${index}`);

function Messages() {
  const viewport = useRef<HTMLDivElement>(null);

  useKeepPlace(viewport);

  return (
    <MessageScroller>
      <MessageScrollerViewport ref={viewport}>
        <MessageScrollerContent className='py-6'>
          <MessageScrollerItem eager messageId='foo'>
            {paragraphs.map((name) => (
              <p key={name}>{`${name} ${'bar '.repeat(40)}`}</p>
            ))}
          </MessageScrollerItem>
        </MessageScrollerContent>
      </MessageScrollerViewport>
    </MessageScroller>
  );
}

test('the text being read stays in place when the chat changes width', async () => {
  const screen = await render(
    <div style={{ height: 400, width: 300 }}>
      <MessageScrollerProvider autoScroll>
        <Messages />
      </MessageScrollerProvider>
    </div>
  );

  const box = screen.container.firstElementChild;
  const viewport = screen.getByRole('region').element();

  if (!(box instanceof HTMLElement)) {
    throw new Error('foo');
  }

  const reading = () => {
    const { top } = viewport.getBoundingClientRect();

    return [...viewport.querySelectorAll('p')]
      .find((paragraph) => paragraph.getBoundingClientRect().bottom > top + 1)
      ?.textContent?.split(' ')[0];
  };

  await expect
    .poll(() =>
      Math.round(
        viewport.scrollHeight - viewport.clientHeight - viewport.scrollTop
      )
    )
    .toBe(0);

  const scrolled = new Promise((resolve) =>
    viewport.addEventListener('scroll', resolve, { once: true })
  );

  viewport.dispatchEvent(new WheelEvent('wheel', { bubbles: true }));
  viewport.querySelectorAll('p')[35]?.scrollIntoView({ block: 'start' });

  await scrolled;

  for (const width of [1200, 300]) {
    box.style.width = `${width}px`;

    await expect.poll(reading).toBe('foo35');
  }
});
