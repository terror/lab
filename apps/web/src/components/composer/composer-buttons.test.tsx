import '@/index.css';
import { composer } from '@/test/composer';
import { renderWithQuery, stubFetch } from '@/test/helpers';
import { point } from '@/test/media';
import { type FollowUp, defaultPreferences } from '@lab/protocol/preferences';
import { expect, test, vi } from 'vitest';

async function expectHint(
  pointer: 'coarse' | 'fine',
  followUp: FollowUp,
  shared: boolean,
  expected: string
) {
  stubFetch(({ pathname }) =>
    Response.json(
      pathname === '/api/preferences'
        ? { preferences: { ...defaultPreferences, followUp } }
        : { default: null, models: [] }
    )
  );

  point(pointer);

  const { screen } = await renderWithQuery(
    composer({
      draft: 'foo',
      onStop: () => undefined,
      people: shared ? [] : undefined,
      running: true,
    })
  );

  const button = screen.getByRole('button', { name: 'Send' });

  button.element().focus();

  await expect
    .poll(
      () =>
        document.getElementById(
          button.element().getAttribute('aria-describedby') ?? ''
        )?.textContent
    )
    .toBe(expected);

  await screen.unmount();

  vi.restoreAllMocks();
}

test('sending during a run says when the message arrives, and its shortcut only where there is a keyboard', async () => {
  await expectHint('fine', 'steer', false, 'Steer the current answer↵');
  await expectHint('coarse', 'steer', false, 'Steer the current answer');
  await expectHint('coarse', 'queue', false, 'Send after this answer');
  await expectHint('coarse', 'steer', true, 'Send to everyone here');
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

test('a second tap right after sending leaves the answer going, and stop works a moment later', async () => {
  stubFetch(() => Response.json({ default: null, models: [] }));

  const now = vi.spyOn(performance, 'now').mockReturnValue(0);

  const onStop = vi.fn();

  const home = await renderWithQuery(
    composer({ draft: 'foo', submitting: true })
  );

  await home.screen.unmount();

  const { screen } = await renderWithQuery(
    composer({ onStop, running: true }),
    home.client
  );

  const stop = screen.getByRole('button', { name: 'Stop' });

  await stop.click();

  expect(onStop).not.toHaveBeenCalled();

  now.mockReturnValue(400);

  await stop.click();

  expect(onStop).toHaveBeenCalledOnce();
});
