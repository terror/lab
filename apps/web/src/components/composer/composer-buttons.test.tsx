import '@/index.css';
import { composer } from '@/test/composer';
import { renderWithQuery, stubFetch } from '@/test/helpers';
import { type FollowUp, defaultPreferences } from '@lab/protocol/preferences';
import { expect, test, vi } from 'vitest';

const matchMedia = window.matchMedia.bind(window);

function point(pointer: 'coarse' | 'fine') {
  vi.spyOn(window, 'matchMedia').mockImplementation((query) =>
    query === '(pointer: coarse)'
      ? matchMedia(pointer === 'coarse' ? 'all' : 'not all')
      : matchMedia(query)
  );
}

async function hint(
  pointer: 'coarse' | 'fine',
  followUp: FollowUp,
  shared: boolean
) {
  stubFetch(({ pathname }) =>
    Response.json(
      pathname === '/api/preferences'
        ? { preferences: { ...defaultPreferences, followUp } }
        : { default: null, models: [] }
    )
  );

  point(pointer);

  const { client, screen } = await renderWithQuery(
    composer({
      draft: 'foo',
      onStop: () => undefined,
      running: true,
      shared,
    })
  );

  await expect.poll(() => client.isFetching()).toBe(0);

  const button = screen.getByRole('button', { name: 'Send' });

  button.element().focus();

  await expect.element(button).toHaveAttribute('aria-describedby');

  const text = document.getElementById(
    button.element().getAttribute('aria-describedby') ?? ''
  )?.textContent;

  await screen.unmount();

  vi.restoreAllMocks();

  return text;
}

test('sending during a run says when the message arrives, and its shortcut only where there is a keyboard', async () => {
  expect([
    await hint('fine', 'steer', false),
    await hint('coarse', 'steer', false),
    await hint('coarse', 'queue', false),
    await hint('coarse', 'steer', true),
  ]).toEqual([
    'Steer the current answer↵',
    'Steer the current answer',
    'Send after this answer',
    'Send to everyone here',
  ]);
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
