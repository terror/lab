import '@/index.css';
import { emulateTouch } from '@/test/helpers';
import { expect, test } from 'vitest';
import { render } from 'vitest-browser-react';

import {
  MessageScroller,
  MessageScrollerContent,
  MessageScrollerItem,
  MessageScrollerProvider,
  MessageScrollerViewport,
} from './message-scroller';

test('messages out of view are still laid out by touch', async () => {
  await emulateTouch();

  const screen = await render(
    <div className='h-100'>
      <MessageScrollerProvider>
        <MessageScroller>
          <MessageScrollerViewport>
            <MessageScrollerContent>
              {['foo', 'bar', 'baz'].map((name) => (
                <MessageScrollerItem key={name} messageId={name}>
                  <p className='h-500'>{name}</p>
                </MessageScrollerItem>
              ))}
            </MessageScrollerContent>
          </MessageScrollerViewport>
        </MessageScroller>
      </MessageScrollerProvider>
    </div>
  );

  const items = [...screen.container.querySelectorAll('[data-message-id]')];

  expect(items.map((item) => getComputedStyle(item).contentVisibility)).toEqual(
    ['visible', 'visible', 'visible']
  );
});
