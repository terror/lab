import { expect, test } from 'vitest';
import { render } from 'vitest-browser-react';

import { useQuoteMark } from './quote-mark';

const quotes = ['"foo": bar'];

function Quoted() {
  useQuoteMark('1', quotes);

  return (
    <div data-chat='main'>
      <div data-message-id='1'>
        <p data-quotable>{'baz "foo": bar'}</p>
      </div>
    </div>
  );
}

test('a quote with quotation marks is marked where it was taken from', async () => {
  await render(<Quoted />);

  const marked = CSS.highlights.get('quoted') ?? [];

  expect([...marked].map(String)).toEqual(quotes);
});
