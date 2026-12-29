import '@/index.css';
import { composer } from '@/test/composer';
import { renderWithQuery, stubFetch } from '@/test/helpers';
import { expect, test, vi } from 'vitest';

const matchMedia = window.matchMedia.bind(window);

function point(pointer: 'coarse' | 'fine') {
  vi.spyOn(window, 'matchMedia').mockImplementation((query) =>
    query === '(pointer: coarse)'
      ? matchMedia(pointer === 'coarse' ? 'all' : 'not all')
      : matchMedia(query)
  );
}

async function hints(pointer: 'coarse' | 'fine', steer: string, queue: string) {
  stubFetch(() => Response.json({ default: null, models: [] }));

  point(pointer);

  const { screen } = await renderWithQuery(
    composer({
      draft: 'foo',
      onSteer: () => undefined,
      onStop: () => undefined,
      running: true,
    })
  );

  for (const [name, hint] of [
    ['Steer', steer],
    ['Queue', queue],
  ] as const) {
    const button = screen.getByRole('button', { name });

    button.element().focus();

    await expect.element(button).toHaveAccessibleDescription(hint);
  }

  await screen.unmount();

  vi.restoreAllMocks();
}

test('steer and queue name their shortcuts only where there is a keyboard', async () => {
  await hints(
    'fine',
    'Steer the current answer ⌘↵',
    'Send after this answer ↵'
  );
  await hints('coarse', 'Steer the current answer', 'Send after this answer');
});

test('the send arrow turns into the stop square when a run starts', async () => {
  stubFetch(() => Response.json({ default: null, models: [] }));

  const props = { draft: 'foo', onStop: () => undefined };

  const { screen } = await renderWithQuery(
    composer({ ...props, running: false })
  );

  const send = screen.getByRole('button', { name: 'Send' }).element();

  await screen.rerender(composer({ ...props, running: true }));

  expect(screen.getByRole('button', { name: 'Stop' }).element()).toBe(send);
});

test('the send button shows a spinner while sending takes a moment', async () => {
  stubFetch(() => Response.json({ default: null, models: [] }));

  const { screen } = await renderWithQuery(
    composer({ draft: 'foo', submitting: true })
  );

  const send = screen.getByRole('button', { name: 'Send' });

  const spinning = () =>
    send.element().querySelector("[data-slot='spinner']") !== null;

  expect(spinning()).toBe(false);

  await expect.element(send).toHaveAttribute('aria-busy', 'true');
  await expect.poll(spinning).toBe(true);

  await screen.rerender(composer({ draft: 'foo', submitting: false }));

  await expect.element(send).toHaveAttribute('aria-busy', 'false');
  await expect.poll(spinning).toBe(false);
});

test('focus moves to the message box when a stopped run ends', async () => {
  stubFetch(() => Response.json({ default: null, models: [] }));

  const props = { onStop: () => undefined };

  const { screen } = await renderWithQuery(
    composer({ ...props, running: true })
  );

  await screen.getByRole('button', { name: 'Stop' }).click();

  await screen.rerender(composer({ ...props, running: false }));

  expect(document.activeElement).toBe(
    screen.getByLabelText('Message').element()
  );
});
