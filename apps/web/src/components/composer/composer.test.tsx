import '@/index.css';
import { Toaster } from '@/components/ui/sonner';
import { useNote } from '@/lib/data/hints';
import { preferencesQueryOptions } from '@/lib/data/preferences';
import { composer, files, paste } from '@/test/composer';
import {
  emulateTouch,
  renderWithQuery,
  sentPaths,
  stubFetch,
} from '@/test/helpers';
import { defaultPreferences } from '@lab/protocol/preferences';
import { QueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { expect, test, vi } from 'vitest';
import { userEvent } from 'vitest/browser';

const matchMedia = window.matchMedia.bind(window);

function point(pointer: 'coarse' | 'fine') {
  vi.spyOn(window, 'matchMedia').mockImplementation((query) =>
    query === '(pointer: coarse)'
      ? matchMedia(pointer === 'coarse' ? 'all' : 'not all')
      : matchMedia(query)
  );
}

async function enter(pointer: 'coarse' | 'fine') {
  stubFetch(() => Response.json({ default: null, models: [] }));

  point(pointer);

  const onSubmit = vi.fn();

  const { screen } = await renderWithQuery(
    composer({ draft: 'foo', onSubmit })
  );

  await screen.getByLabelText('Message').click();
  await userEvent.keyboard('{Enter}');

  const calls = onSubmit.mock.calls;

  await screen.unmount();

  vi.restoreAllMocks();

  return calls;
}

test('enter sends on desktop and adds a line on touch screens', async () => {
  expect([await enter('fine'), await enter('coarse')]).toEqual([[['foo']], []]);
});

test('lines sit close together, so the cursor in Safari and the Mac app is not much taller than the text', async () => {
  stubFetch(() => Response.json({ default: null, models: [] }));

  const { screen } = await renderWithQuery(composer({ draft: 'foo' }));

  expect(
    getComputedStyle(screen.getByLabelText('Message').element()).lineHeight
  ).toBe('22px');
});

test('a draft that waits during a run can be steered or queued, and the run stopped', async () => {
  stubFetch(() => Response.json({ default: null, models: [] }));

  const onSteer = vi.fn();
  const onStop = vi.fn();
  const onSubmit = vi.fn();

  const { screen } = await renderWithQuery(
    composer({ draft: 'foo', onSteer, onStop, onSubmit, running: true })
  );

  for (const name of ['Steer', 'Queue', 'Stop']) {
    await screen.getByRole('button', { name }).click();
  }

  expect({
    buttons: [...screen.container.querySelectorAll('button')].map(
      (button) => button.getAttribute('aria-label') ?? button.textContent
    ),
    queued: onSubmit.mock.calls,
    steered: onSteer.mock.calls,
    stops: onStop.mock.calls.length,
  }).toEqual({
    buttons: ['Add photos and files', 'Steer', 'Queue', 'Stop'],
    queued: [['foo']],
    steered: [['foo']],
    stops: 1,
  });
});

async function sharedButtons(draft: string) {
  const { screen } = await renderWithQuery(
    composer({
      draft,
      onSteer: vi.fn(),
      onStop: vi.fn(),
      running: true,
      shared: true,
    })
  );

  const shown = [...screen.container.querySelectorAll('button')].map(
    (button) => button.getAttribute('aria-label') ?? button.textContent
  );

  await screen.unmount();

  return shown;
}

test('a draft that doesn’t ask Lab sends right away in a shared chat', async () => {
  stubFetch(() => Response.json({ default: null, models: [] }));

  expect([await sharedButtons('foo'), await sharedButtons('@Lab foo')]).toEqual(
    [
      ['Add photos and files', 'Ask Lab', 'Send', 'Stop'],
      ['Add photos and files', 'Ask Lab', 'Steer', 'Queue', 'Stop'],
    ]
  );
});

const people = ['bar', 'baz'].map((name) => ({ id: name, image: null, name }));

function SharedDraft({ initial }: { initial: string }) {
  const [draft, setDraft] = useState(initial);

  return composer({ draft, onDraftChange: setDraft, people, shared: true });
}

test('Ask Lab mentions it in the draft and hands back the keyboard', async () => {
  stubFetch(() => Response.json({ default: null, models: [] }));

  const { screen } = await renderWithQuery(<SharedDraft initial='foo' />);

  const ask = screen.getByRole('button', { name: 'Ask Lab', pressed: false });

  await ask.click();

  const message = screen.getByLabelText('Message');

  await expect.element(message).toHaveValue('@Lab foo');
  await expect.element(message).toHaveFocus();

  await screen.getByRole('button', { name: 'Ask Lab', pressed: true }).click();

  await expect.element(message).toHaveValue('foo');
});

test('the mark behind a mention stays with the text as a long draft scrolls', async () => {
  stubFetch(() => Response.json({ default: null, models: [] }));

  const { screen } = await renderWithQuery(
    <SharedDraft initial={`${'foo '.repeat(400)}@Lab\n`} />
  );

  const message = screen.getByLabelText('Message').element();
  const marks = screen.container.querySelector('[data-slot=draft-marks]');

  message.scrollTop = message.scrollHeight;

  await expect.poll(() => marks?.scrollTop).toBeGreaterThan(0);

  expect({
    height: marks?.scrollHeight,
    top: marks?.scrollTop,
    width: marks?.clientWidth,
  }).toEqual({
    height: message.scrollHeight,
    top: message.scrollTop,
    width: message.clientWidth,
  });
});

test('typing @ offers Lab and the people in the chat, and adds the one chosen at the caret', async () => {
  stubFetch(() => Response.json({ default: null, models: [] }));

  const { screen } = await renderWithQuery(<SharedDraft initial='foo ' />);

  const options = () =>
    [...screen.container.querySelectorAll('[role=option]')].map(
      ({ textContent }) => textContent
    );

  await screen.getByLabelText('Message').click();
  await userEvent.keyboard('{End}');

  const seen = [];

  for (const keys of ['@', 'b', '{ArrowDown}{Enter}', '@lab', '{Enter}']) {
    await userEvent.keyboard(keys);
    seen.push(options());
  }

  const message = screen.getByLabelText('Message');

  expect({
    marks: [
      ...screen.container.querySelectorAll('[data-slot=draft-marks] span'),
    ].map(({ textContent }) => textContent),
    seen,
    text: message.element().textContent,
  }).toEqual({
    marks: ['@baz', '@lab'],
    seen: [
      [
        'LabAnswers in this chat',
        'BbarGets a notification',
        'BbazGets a notification',
      ],
      ['BbarGets a notification', 'BbazGets a notification'],
      [],
      [],
      [],
    ],
    text: 'foo @baz @lab',
  });
});

test('slash commands run from the composer', async () => {
  const fetch = stubFetch(() => new Response(null, { status: 202 }));

  const onDraftChange = vi.fn();

  const { screen } = await renderWithQuery(
    composer({
      commandContext: {
        conversationId: 7,
        lastReply: undefined,
        newChat: undefined,
      },
      draft: '/',
      onDraftChange,
    })
  );

  const options = screen
    .getByRole('listbox', { name: 'Commands' })
    .element().textContent;

  await screen.getByLabelText('Message').click();
  await userEvent.keyboard('{Enter}');

  await expect
    .poll(() => sentPaths(fetch, 'POST'))
    .toContain('/api/conversations/7/compact');

  expect({ draft: onDraftChange.mock.calls, options }).toEqual({
    draft: [['']],
    options: '/compactSummarize earlier messages to free up context',
  });
});

test('arrow keys move through slash commands and escape closes them until the next one', async () => {
  stubFetch(() => Response.json({ default: null, models: [] }));

  const commandContext = {
    conversationId: 7,
    lastReply: 'foo',
    newChat: () => undefined,
  };

  const { screen } = await renderWithQuery(
    composer({ commandContext, draft: '/' })
  );

  const message = screen.getByLabelText('Message');

  const current = () => {
    const option = screen.container.querySelector(
      '[role="option"][aria-selected="true"]'
    );

    return message.element().getAttribute('aria-activedescendant') ===
      option?.id
      ? option?.textContent
      : undefined;
  };

  await message.click();

  const selected = [current()];

  for (const key of ['{ArrowUp}', '{ArrowDown}', '{ArrowDown}']) {
    await userEvent.keyboard(key);
    selected.push(current());
  }

  await userEvent.keyboard('{Escape}');

  const open =
    screen.container.querySelector('[aria-label="Commands"]') !== null;

  await screen.rerender(composer({ commandContext, draft: '' }));
  await screen.rerender(composer({ commandContext, draft: '/' }));

  expect({ next: current(), open, selected }).toEqual({
    next: '/compactSummarize earlier messages to free up context',
    open: false,
    selected: [
      '/compactSummarize earlier messages to free up context',
      '/newStart a new chat',
      '/compactSummarize earlier messages to free up context',
      '/copyCopy the last reply',
    ],
  });
});

test('on a touch screen the buttons sit far enough apart that their hit areas never overlap', async () => {
  await emulateTouch();

  stubFetch(() => Response.json({ default: null, models: [] }));

  const { screen } = await renderWithQuery(composer());

  const edges = ['Model', 'Dictate', 'Send'].map((name) =>
    screen.getByRole('button', { name }).element().getBoundingClientRect()
  );

  expect(
    edges.slice(1).map((edge, index) => edge.left - (edges[index]?.right ?? 0))
  ).toEqual([12, 12]);
});

test('a message with too many files says how many fit', async () => {
  stubFetch(() => Response.json({ default: null, models: [] }));

  const onSubmit = vi.fn();

  const { screen } = await renderWithQuery(
    <>
      {composer({ attachments: [...files, ...files], onSubmit })}
      <Toaster />
    </>
  );

  await screen.getByRole('button', { name: 'Send' }).click();

  await expect
    .element(screen.getByText('You can attach up to 8 files.'))
    .toBeVisible();

  expect(onSubmit.mock.calls).toEqual([]);
});

test('a message waits for the files still being read', async () => {
  stubFetch(() => Response.json({ default: null, models: [] }));

  const onSubmit = vi.fn();

  const { screen } = await renderWithQuery(
    composer({ draft: 'foo', onSubmit })
  );

  const bytes = Promise.withResolvers<ArrayBuffer>();

  vi.spyOn(File.prototype, 'arrayBuffer').mockReturnValue(bytes.promise);

  const message = screen.getByLabelText('Message');
  const send = screen.getByRole('button', { name: 'Send' });

  await message.click();

  paste(message.element(), [new File(['bar'], 'bar')]);

  await expect.element(send).toBeDisabled();
  await userEvent.keyboard('{Enter}');

  expect(onSubmit).not.toHaveBeenCalled();

  bytes.resolve(new ArrayBuffer());

  await expect.element(send).toBeEnabled();
  await userEvent.keyboard('{Enter}');

  expect(onSubmit.mock.calls).toEqual([['foo']]);
});

test('enter leaves a draft alone while its blank is selected', async () => {
  stubFetch(() => Response.json({ default: null, models: [] }));

  const onSubmit = vi.fn();

  const { screen } = await renderWithQuery(
    composer({ draft: 'foo … bar', onSubmit })
  );

  const message = screen.getByLabelText('Message');

  await message.click();

  const element = message.element();

  if (element instanceof HTMLTextAreaElement) {
    element.setSelectionRange(4, 5);
  }

  await userEvent.keyboard('{Enter}');

  expect(onSubmit.mock.calls).toEqual([]);
});

function Planned() {
  const [draft, setDraft] = useState('');

  useNote('plan', true);

  return composer({ draft, onDraftChange: setDraft });
}

test('a margin note sits under the composer until a keystroke', async () => {
  const preferences = { ...defaultPreferences, hints: ['foo'] };

  stubFetch((url) =>
    url.pathname === '/api/preferences/hints'
      ? Response.json({
          fresh: true,
          preferences: { ...preferences, hints: ['foo', 'plan'] },
        })
      : Response.json({ default: null, models: [] })
  );

  const client = new QueryClient();

  client.setQueryData(preferencesQueryOptions.queryKey, preferences);

  const { screen } = await renderWithQuery(<Planned />, client);

  const note = () =>
    screen.container.querySelector('[data-slot=margin-note]')?.textContent;

  await expect.poll(note).toBe('I’ll tick these off as I go.');

  await screen.getByLabelText('Message').click();
  await userEvent.keyboard('f');

  await expect.poll(note).toBe('');
});
