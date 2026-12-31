import { toolRenderer } from '@/components/tools';
import { OpenApp } from '@/components/tools/artifact-card';
import type { ToolView } from '@/components/tools/types';
import { ToolConversation } from '@/lib/chat/tool-history';
import {
  captureFrame,
  renderWithQuery,
  renderWithRouter,
  sent,
  stubFetch,
} from '@/test/helpers';
import { toolViewOf } from '@/test/tools';
import { expect, test } from 'vitest';

function card(active: boolean, history: ToolView['history'] = []) {
  return (
    <OpenApp value={{ open: () => undefined, shown: undefined }}>
      <ToolConversation value={7}>
        {toolRenderer('artifact_create').inline?.(
          toolViewOf({
            status: active ? 'running' : 'done',
            args: { content: 'foo', id: 'bar', title: 'baz' },
            details: active
              ? undefined
              : { id: 'bar', title: 'baz', version: 1 },
            history,
          })
        )}
      </ToolConversation>
    </OpenApp>
  );
}

function frame(container: HTMLElement) {
  const element = container.querySelector('iframe');

  return {
    height: element?.style.height,
    preview: element?.hasAttribute('data-preview'),
  };
}

test('an artifact built in view switches on from its grey preview height, and one opened later does not', async () => {
  stubFetch(() => new Response(null, { status: 204 }));

  const { screen } = await renderWithQuery(card(true));

  expect(frame(screen.container)).toEqual({ height: '360px', preview: true });

  await screen.rerender(card(false));

  expect(frame(screen.container)).toEqual({ height: '360px', preview: true });

  await screen.unmount();

  const later = await renderWithQuery(card(false));

  expect(frame(later.screen.container)).toEqual({
    height: '48px',
    preview: false,
  });
});

test('a building artifact draws one more cell of its face for every 600 characters', async () => {
  const { screen } = await renderWithQuery(building('foo'.repeat(400)));

  const lit = [...screen.container.querySelectorAll('[data-slot=sigil] rect')]
    .filter((cell) => cell.getAttribute('opacity') === '1')
    .map((cell) => `${cell.getAttribute('x')},${cell.getAttribute('y')}`);

  expect(lit).toEqual(['6.5,6.5', '6.5,0.5', '3.5,6.5', '9.5,6.5']);
});

function building(content: string) {
  return (
    <ToolConversation value={7}>
      {toolRenderer('artifact_create').inline?.(
        toolViewOf({
          status: 'running',
          args: { content, id: 'bar', title: 'bar' },
        })
      )}
    </ToolConversation>
  );
}

test('a building artifact holds its frame’s room until there is something to see', async () => {
  const { screen } = await renderWithQuery(building(''));

  await screen.rerender(building('<style>p {}'));

  const reserved = screen.container.querySelector<HTMLElement>(
    '[data-slot=skeleton]'
  )?.style.height;

  await screen.rerender(building('<style>p {}</style><p>qux</p>'));

  await expect
    .poll(() => screen.container.querySelector('iframe')?.style.height)
    .toBe('360px');

  expect({
    reserved,
    skeleton: screen.container.querySelector('[data-slot=skeleton]'),
  }).toEqual({ reserved: '360px', skeleton: null });
});

function changing(shown?: string) {
  return (
    <OpenApp value={{ open: () => undefined, shown }}>
      <ToolConversation value={7}>
        {toolRenderer('artifact_update').inline?.(
          toolViewOf({
            status: 'running',
            args: { id: 'foo' },
            history: [
              {
                args: { content: '<p>baz</p>', id: 'foo', title: 'Qux' },
                details: { id: 'foo', title: 'Qux', version: 1 },
                name: 'artifact_create',
              },
            ],
          })
        )}
      </ToolConversation>
    </OpenApp>
  );
}

test('an app being changed keeps its working version on screen, once', async () => {
  const { screen } = await renderWithQuery(changing());

  const seen = () => ({
    frame: screen.container.querySelector('iframe')?.title,
    text: screen.container.textContent,
  });

  expect(seen()).toEqual({ frame: 'Qux', text: 'Updating Qux' });

  await screen.rerender(changing('foo'));

  expect(seen()).toEqual({ frame: undefined, text: 'Updating Qux' });
});

test('an app stays on screen when a restored version is read later', async () => {
  stubFetch(() => new Response(null, { status: 204 }));

  const { screen } = await renderWithQuery(
    card(false, [
      {
        args: { id: 'bar' },
        details: { id: 'bar', title: 'baz', version: 2 },
        name: 'artifact_read',
      },
    ])
  );

  expect(screen.container.querySelector('iframe')?.title).toBe('baz');
});

test('a deleted app leaves a note in its chat', async () => {
  stubFetch(() => Response.json({ error: 'foo' }, { status: 404 }));

  const { screen } = await renderWithRouter(() => card(false));

  await expect
    .poll(() => screen.container.textContent)
    .toBe('baz was deleted.');
});

const trial = (active: boolean, steps?: object[]) => (
  <ToolConversation value={7}>
    {toolRenderer('artifact_create').inline?.(
      toolViewOf({
        status: active ? 'running' : 'done',
        args: { content: 'foo', id: 'bar', test: steps, title: 'baz' },
        details: { id: 'bar', title: 'baz', version: 1 },
      })
    )}
  </ToolConversation>
);

test('a hidden copy of an app runs Lab’s test without saving anything', async () => {
  const fetch = stubFetch(() => new Response(null, { status: 204 }));
  const ports = captureFrame('baz test');
  const steps = [{ do: 'click', target: 'foo' }];

  await renderWithRouter(() => trial(true, steps));

  await expect.poll(() => ports).toHaveLength(1);

  const received: unknown[] = [];
  const [port] = ports;

  port?.addEventListener('message', ({ data }) => {
    if (data.type === 'reply' || data.type === 'test') {
      received.push(data);
    }
  });
  port?.start();

  const call = (id: number, method: string, args: object) =>
    port?.postMessage({ active: false, args, id, method, type: 'call' });

  call(1, 'store.set', { key: 'foo', value: '1' });
  call(2, 'store.get', { key: 'foo' });
  port?.postMessage({ blank: false, run: 1, type: 'settled' });

  await expect
    .poll(() => received)
    .toEqual([
      { id: 1, type: 'reply', value: undefined },
      { id: 2, type: 'reply', value: '1' },
      { steps, type: 'test' },
    ]);

  port?.postMessage({ message: 'corge', run: 1, type: 'error' });
  port?.postMessage({ problem: 'grault', type: 'tested' });

  await expect
    .poll(() => sent(fetch, 'POST'))
    .toEqual([
      [
        'POST',
        '/api/conversations/7/artifacts/bar/trial',
        JSON.stringify({
          blank: false,
          errors: ['grault', 'corge'],
          tested: true,
          version: 1,
        }),
      ],
    ]);
});

test('an app reports how it ran while Lab waits for it, and only then', async () => {
  const fetch = stubFetch(() => new Response(null, { status: 204 }));
  const ports = captureFrame();

  for (const active of [true, false]) {
    const { screen } = await renderWithRouter(() => trial(active));

    await expect.poll(() => ports).toHaveLength(1);

    const [port] = ports.splice(0);

    port?.postMessage({ message: 'corge', run: 1, type: 'error' });
    port?.postMessage({ run: 1, type: 'held' });
    port?.postMessage({ blank: false, run: 1, type: 'settled' });

    await expect.element(screen.getByText('corge')).toBeVisible();

    await expect
      .element(
        screen.getByText('You’re still seeing the last version that worked.')
      )
      .toBeVisible();

    await expect
      .poll(() => sent(fetch, 'POST'))
      .toEqual([
        [
          'POST',
          '/api/conversations/7/artifacts/bar/trial',
          JSON.stringify({ blank: false, errors: ['corge'], version: 1 }),
        ],
      ]);

    await screen.unmount();
  }
});
