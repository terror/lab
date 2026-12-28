import '@/index.css';
import { Toaster } from '@/components/ui/sonner';
import { useNote } from '@/lib/data/hints';
import { preferencesQueryOptions } from '@/lib/data/preferences';
import { scannedPdf } from '@/test/files';
import {
  emulateTouch,
  renderWithQuery,
  sentPaths,
  stubFetch,
} from '@/test/helpers';
import { defaultPreferences } from '@lab/server/schemas';
import { QueryClient } from '@tanstack/react-query';
import { type ComponentProps, useState } from 'react';
import { expect, test, vi } from 'vitest';
import { userEvent } from 'vitest/browser';

import { Composer } from './composer';

const matchMedia = window.matchMedia.bind(window);

function point(pointer: 'coarse' | 'fine') {
  vi.spyOn(window, 'matchMedia').mockImplementation((query) =>
    query === '(pointer: coarse)'
      ? matchMedia(pointer === 'coarse' ? 'all' : 'not all')
      : matchMedia(query)
  );
}

const files = Array.from({ length: 7 }, () => ({
  name: 'foo',
  text: 'foo',
  type: 'file' as const,
}));

function composer(props: Partial<ComponentProps<typeof Composer>> = {}) {
  return (
    <Composer
      attachments={[]}
      draft=''
      model={undefined}
      onAttachmentsChange={() => undefined}
      onDraftChange={() => undefined}
      onModelChange={() => undefined}
      onSubmit={() => undefined}
      {...props}
    />
  );
}

function paste(message: Element, pasted: File[], text?: string) {
  const clipboardData = new DataTransfer();

  if (text !== undefined) {
    clipboardData.setData('text/plain', text);
  }

  for (const file of pasted) {
    clipboardData.items.add(file);
  }

  return message.dispatchEvent(
    new ClipboardEvent('paste', {
      bubbles: true,
      cancelable: true,
      clipboardData,
    })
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

test('pasted files fill the attachment slots that are left', async () => {
  stubFetch(() => Response.json({ default: null, models: [] }));

  const onAttachmentsChange = vi.fn();

  const { screen } = await renderWithQuery(
    <>
      {composer({ attachments: files, onAttachmentsChange })}
      <Toaster />
    </>
  );

  paste(screen.getByLabelText('Message').element(), [
    new File(['bar'], 'bar'),
    new File(['baz'], 'baz'),
  ]);

  await expect
    .element(screen.getByText('You can attach up to 8 files.'))
    .toBeVisible();

  expect(onAttachmentsChange.mock.calls.map(([update]) => update([]))).toEqual([
    [{ name: 'bar', text: 'bar', type: 'file' }],
  ]);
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

test('pasted text is kept and its picture can be attached', async () => {
  stubFetch(() => Response.json({ default: null, models: [] }));

  const onAttachmentsChange = vi.fn();

  const { screen } = await renderWithQuery(
    <>
      {composer({ onAttachmentsChange })}
      <Toaster />
    </>
  );

  const canvas = new OffscreenCanvas(1, 1);

  canvas.getContext('2d');

  const image = await canvas.convertToBlob();

  const message = screen.getByLabelText('Message').element();
  const picture = new File([image], 'foo.png', { type: 'image/png' });

  expect([
    paste(message, [picture], 'foo.png'),
    paste(message, [picture], 'bar'),
  ]).toEqual([false, true]);

  await expect.poll(() => onAttachmentsChange.mock.calls.length).toBe(1);

  await screen.getByRole('button', { name: 'Attach image' }).click();

  await expect.poll(() => onAttachmentsChange.mock.calls.length).toBe(2);
});

test('a scan with more pages than there is room for is left out', async () => {
  stubFetch(() => Response.json({ default: null, models: [] }));

  const onAttachmentsChange = vi.fn();

  const { screen } = await renderWithQuery(
    <>
      {composer({ attachments: files, onAttachmentsChange })}
      <Toaster />
    </>
  );

  paste(screen.getByLabelText('Message').element(), [
    new File([scannedPdf(2)], 'bar.pdf'),
  ]);

  await expect
    .element(
      screen.getByText(
        'Couldn’t attach bar.pdf because each of its 2 scanned pages counts as a file, and you can attach up to 8 files. Try fewer pages.'
      )
    )
    .toBeVisible();

  expect(
    onAttachmentsChange.mock.calls.map(([update]) => update(files))
  ).toEqual([files]);
});

test('a message waits for the files still being read', async () => {
  stubFetch(() => Response.json({ default: null, models: [] }));

  const onSubmit = vi.fn();

  const { screen } = await renderWithQuery(
    composer({ draft: 'foo', onSubmit })
  );

  const text = Promise.withResolvers<string>();

  vi.spyOn(File.prototype, 'text').mockReturnValue(text.promise);

  const message = screen.getByLabelText('Message');
  const send = screen.getByRole('button', { name: 'Send' });

  await message.click();

  paste(message.element(), [new File(['bar'], 'bar')]);

  await expect.element(send).toBeDisabled();
  await userEvent.keyboard('{Enter}');

  expect(onSubmit).not.toHaveBeenCalled();

  text.resolve('bar');

  await expect.element(send).toBeEnabled();
  await userEvent.keyboard('{Enter}');

  expect(onSubmit.mock.calls).toEqual([['foo']]);
});

test('on a phone the attach menu opens as a sheet', async () => {
  stubFetch(() => Response.json({ default: null, models: [] }));

  vi.spyOn(window, 'matchMedia').mockImplementation((query) =>
    matchMedia(
      query === '(pointer: coarse) and (max-width: 767px)' ? 'all' : query
    )
  );

  const { screen } = await renderWithQuery(composer());

  await screen.getByRole('button', { name: 'Add photos and files' }).click();

  const sheet = screen.getByRole('dialog', { name: 'Add to your message' });

  await expect.element(sheet).toBeVisible();

  expect(
    [...sheet.element().querySelectorAll('button')].map(
      (button) => button.textContent
    )
  ).toEqual(['Add photos and files', 'Add from library']);
});

test('a message with no room for more files can still start in the background', async () => {
  stubFetch(() => Response.json({ default: null, models: [] }));

  const onBackground = vi.fn();

  const { screen } = await renderWithQuery(
    composer({ attachments: [...files, ...files.slice(0, 1)], onBackground })
  );

  await screen.getByRole('button', { name: 'Add photos and files' }).click();
  await screen.getByRole('menuitem', { name: /^Start in background/ }).click();

  expect(onBackground.mock.calls).toEqual([['']]);
});

test('focus moves to the message box when a file is removed', async () => {
  stubFetch(() => Response.json({ default: null, models: [] }));

  const { screen } = await renderWithQuery(
    composer({ attachments: files.slice(0, 1) })
  );

  screen.getByRole('button', { name: 'Remove foo' }).element().focus();

  await userEvent.keyboard('{Enter}');

  expect(document.activeElement).toBe(
    screen.getByLabelText('Message').element()
  );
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
