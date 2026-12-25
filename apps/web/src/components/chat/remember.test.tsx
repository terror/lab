import { toolRenderer } from '@/components/tools';
import { Button } from '@/components/ui/button';
import { reduceMotion, renderWithRouter } from '@/test/helpers';
import { springFit } from '@/test/spring';
import { useState } from 'react';
import { expect, test } from 'vitest';
import { render } from 'vitest-browser-react';
import '@/index.css';

import { ToolCards } from './tool-steps';

const saved = {
  details: { id: 'baz', text: 'foo' },
  output: '',
  status: 'done',
} as const;

function Remember({ live, name }: { live: boolean; name: string }) {
  const [result, setResult] = useState(live ? undefined : saved);

  return (
    <>
      <Button onClick={() => setResult(saved)}>baz</Button>
      <ToolCards
        call={{
          arguments: { id: 'baz', text: 'foo' },
          id: 'bar',
          name,
          type: 'toolCall',
        }}
        progress={undefined}
        result={result}
        working
      />
    </>
  );
}

async function remember(live: boolean, name = 'remember') {
  const { screen } = await renderWithRouter(() => (
    <Remember live={live} name={name} />
  ));

  await screen.getByRole('button', { name: 'baz' }).click();

  const note = screen.getByText('foo');

  await expect.element(note).toBeVisible();

  const ribbon = screen.container.querySelector('[data-slot=chip] svg');

  const flourish = {
    ribbon: ribbon && getComputedStyle(ribbon).animationName,
    sweep: getComputedStyle(note.element(), '::before').animationName,
  };

  await screen.unmount();

  return flourish;
}

test.each([
  ['remember', 'RememberedfooManage'],
  ['memory_update', 'UpdatedfooManage'],
])('%s shows its memory in the reply', async (name, shown) => {
  const { screen } = await renderWithRouter(() =>
    toolRenderer(name).inline?.({
      active: false,
      args: { text: 'foo' },
      callId: 'bar',
      details: { id: 'baz', text: 'foo' },
      history: [],
      output: '',
    })
  );

  await expect.element(screen.getByText('foo')).toBeVisible();

  expect(screen.container.textContent).toBe(shown);
});

test('a memory saved while the chat is open drops its ribbon and sweeps a highlight', async () => {
  expect([await remember(true), await remember(false)]).toEqual([
    { ribbon: 'ribbon-drop', sweep: 'highlight-sweep, highlight-fade' },
    { ribbon: 'none', sweep: 'none' },
  ]);
});

test('a forgotten memory and reduced motion skip the ribbon, and reduced motion only fades the highlight', async () => {
  const forgotten = await remember(true, 'forget');

  await reduceMotion();

  expect([forgotten, await remember(true)]).toEqual([
    { ribbon: 'none', sweep: 'none' },
    { ribbon: 'none', sweep: 'highlight-show, highlight-fade' },
  ]);
});

test('the ribbon drops on a curve that follows the lively spring preset', async () => {
  const screen = await render(<span data-ribbon data-testid='foo' />);

  expect(springFit(screen.getByTestId('foo').element(), 'lively')).toEqual({
    drift: true,
    stops: 60,
  });
});

test('a forget that failed shows no chip', () => {
  expect(
    toolRenderer('forget').inline?.({
      active: false,
      args: { id: 'baz' },
      callId: 'bar',
      details: undefined,
      history: [
        {
          args: { text: 'foo' },
          details: { id: 'baz', text: 'foo' },
          name: 'remember',
        },
      ],
      output: 'No memory has the id baz.',
    })
  ).toBeUndefined();
});

test('a remember or forget that failed with an error shows no chip', () => {
  const details = {
    error: { issues: [], kind: 'failed', message: 'qux' },
  };

  const inline = (name: string) =>
    toolRenderer(name).inline?.({
      active: false,
      args: { id: 'baz', text: 'foo' },
      callId: 'bar',
      details,
      history: [
        {
          args: { text: 'foo' },
          details: { id: 'baz', text: 'foo' },
          name: 'remember',
        },
      ],
      output: 'qux',
    });

  expect([inline('remember'), inline('forget')]).toEqual([
    undefined,
    undefined,
  ]);
});
