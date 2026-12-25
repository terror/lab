import { toolRenderer } from '@/components/tools';
import { ToolConversation, type ToolView } from '@/components/tools/types';
import {
  captureFrame,
  renderWithQuery,
  renderWithRouter,
  stubFetch,
} from '@/test/helpers';
import { expect, test } from 'vitest';
import { userEvent } from 'vitest/browser';

test('a full-screen artifact opens focused on its dialog so Escape closes it', async () => {
  const { screen } = await renderWithQuery(card(false));

  await screen.getByRole('button', { name: 'Full screen' }).click();

  await expect.element(screen.getByRole('dialog')).toHaveFocus();

  await userEvent.keyboard('{Escape}');

  await expect.element(screen.getByRole('dialog')).not.toBeInTheDocument();
});

test('an app in the chat loads again after it saves in full screen', async () => {
  stubFetch(() => new Response(null, { status: 204 }));

  const ports = captureFrame();

  const { screen } = await renderWithRouter(() => (
    <ToolConversation value={7}>{card(false)}</ToolConversation>
  ));

  const inline = () => screen.container.querySelector('iframe');

  const visit = async (save: boolean) => {
    const before = inline();
    const opened = ports.length;

    await screen.getByRole('button', { name: 'Full screen' }).click();

    await expect.poll(() => ports.length).toBe(opened + 1);

    if (save) {
      const saved = new Promise((resolve) =>
        ports.at(-1)?.addEventListener('message', resolve, { once: true })
      );

      ports.at(-1)?.start();
      ports.at(-1)?.postMessage({
        active: true,
        args: { key: 'foo', value: 'bar' },
        id: 1,
        method: 'store.set',
        type: 'call',
      });

      await saved;
    }

    await userEvent.keyboard('{Escape}');

    await expect.element(screen.getByRole('dialog')).not.toBeInTheDocument();

    return inline() !== before;
  };

  await expect.poll(() => ports.length).toBe(1);

  expect([await visit(false), await visit(true)]).toEqual([false, true]);
});

function card(active: boolean, history: ToolView['history'] = []) {
  return toolRenderer('artifact_create').inline?.({
    active,
    args: { content: 'foo', id: 'bar', title: 'baz' },
    callId: 'qux',
    details: active ? undefined : { id: 'bar', title: 'baz', version: 1 },
    history,
    output: '',
  });
}

function frame(container: HTMLElement) {
  const element = container.querySelector('iframe');

  return {
    height: element?.style.height,
    preview: element?.hasAttribute('data-preview'),
  };
}

test('an artifact built in view switches on from its grey preview height, and one opened later does not', async () => {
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
      {toolRenderer('artifact_create').inline?.({
        active: true,
        args: { content, id: 'bar', title: 'bar' },
        callId: 'baz',
        details: undefined,
        history: [],
        output: '',
      })}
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

test('an app being changed keeps its working version on screen', async () => {
  const { screen } = await renderWithQuery(
    <ToolConversation value={7}>
      {toolRenderer('artifact_update').inline?.({
        active: true,
        args: { id: 'foo' },
        callId: 'bar',
        details: undefined,
        history: [
          {
            args: { content: '<p>baz</p>', id: 'foo', title: 'Qux' },
            details: { id: 'foo', title: 'Qux', version: 1 },
            name: 'artifact_create',
          },
        ],
        output: '',
      })}
    </ToolConversation>
  );

  expect({
    frame: screen.container.querySelector('iframe')?.title,
    text: screen.container.textContent,
  }).toEqual({ frame: 'Qux', text: 'Updating Qux' });
});

test('an app stays on screen when a restored version is read later', async () => {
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
