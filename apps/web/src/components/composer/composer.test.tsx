import '@/index.css';
import { Toaster } from '@/components/ui/sonner';
import { TooltipProvider } from '@/components/ui/tooltip';
import { scannedPdf } from '@/test/files';
import { renderWithQuery, requestUrl, stubFetch } from '@/test/helpers';
import { expect, test, vi } from 'vitest';
import { cdp, userEvent } from 'vitest/browser';

import { Composer } from './composer';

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
    <TooltipProvider>
      <Composer
        attachments={[]}
        draft='foo'
        model={undefined}
        onAttachmentsChange={() => undefined}
        onDraftChange={() => undefined}
        onModelChange={() => undefined}
        onSubmit={onSubmit}
      />
    </TooltipProvider>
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

function drafting({
  onSteer = () => undefined,
  onStop = () => undefined,
  onSubmit = () => undefined,
}: {
  onSteer?: (content: string) => void;
  onStop?: () => void;
  onSubmit?: (content: string) => void;
}) {
  return (
    <TooltipProvider>
      <Composer
        attachments={[]}
        draft='foo'
        model={undefined}
        onAttachmentsChange={() => undefined}
        onDraftChange={() => undefined}
        onModelChange={() => undefined}
        onSteer={onSteer}
        onStop={onStop}
        onSubmit={onSubmit}
        running
      />
    </TooltipProvider>
  );
}

test('a draft that waits during a run can be steered or queued, and the run stopped', async () => {
  stubFetch(() => Response.json({ default: null, models: [] }));

  const onSteer = vi.fn();
  const onStop = vi.fn();
  const onSubmit = vi.fn();

  const { screen } = await renderWithQuery(
    drafting({ onSteer, onStop, onSubmit })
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

  const { screen } = await renderWithQuery(drafting({}));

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
    <TooltipProvider>
      <Composer
        attachments={[]}
        commandContext={{
          conversationId: 7,
          lastReply: undefined,
          newChat: undefined,
        }}
        draft='/'
        model={undefined}
        onAttachmentsChange={() => undefined}
        onDraftChange={onDraftChange}
        onModelChange={() => undefined}
        onSubmit={() => undefined}
      />
    </TooltipProvider>
  );

  const options = screen
    .getByRole('list', { name: 'Commands' })
    .element().textContent;

  await screen.getByLabelText('Message').click();
  await userEvent.keyboard('{Enter}');

  await expect
    .poll(() =>
      fetch.mock.calls.map(([input, init]) => [
        requestUrl(input).pathname,
        init?.method ?? (input instanceof Request ? input.method : 'GET'),
      ])
    )
    .toContainEqual(['/api/conversations/7/compact', 'POST']);

  expect({ draft: onDraftChange.mock.calls, options }).toEqual({
    draft: [['']],
    options: '/compactSummarize earlier messages to free up context',
  });
});

test('arrow keys move through slash commands and escape closes them', async () => {
  stubFetch(() => Response.json({ default: null, models: [] }));

  const { screen } = await renderWithQuery(
    <TooltipProvider>
      <Composer
        attachments={[]}
        commandContext={{
          conversationId: 7,
          lastReply: 'foo',
          newChat: () => undefined,
        }}
        draft='/'
        model={undefined}
        onAttachmentsChange={() => undefined}
        onDraftChange={() => undefined}
        onModelChange={() => undefined}
        onSubmit={() => undefined}
      />
    </TooltipProvider>
  );

  const message = screen.getByLabelText('Message');

  const current = () => {
    const option = screen.container.querySelector('[aria-current="true"]');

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

  expect({
    open: screen.container.querySelector('[aria-label="Commands"]') !== null,
    selected,
  }).toEqual({
    open: false,
    selected: [
      '/compactSummarize earlier messages to free up context',
      '/newStart a new chat',
      '/compactSummarize earlier messages to free up context',
      '/copyCopy the last reply',
    ],
  });
});

function composer(running: boolean) {
  return (
    <TooltipProvider>
      <Composer
        attachments={[]}
        draft='foo'
        model={undefined}
        onAttachmentsChange={() => undefined}
        onDraftChange={() => undefined}
        onModelChange={() => undefined}
        onStop={() => undefined}
        onSubmit={() => undefined}
        running={running}
      />
    </TooltipProvider>
  );
}

test('the send arrow turns into the stop square when a run starts', async () => {
  stubFetch(() => Response.json({ default: null, models: [] }));

  const { screen } = await renderWithQuery(composer(false));

  const send = screen.getByRole('button', { name: 'Send' }).element();

  await screen.rerender(composer(true));

  expect(screen.getByRole('button', { name: 'Stop' }).element()).toBe(send);
});

test('on a touch screen the buttons sit far enough apart that their hit areas never overlap', async ({
  onTestFinished,
}) => {
  await cdp().send('Emulation.setTouchEmulationEnabled', { enabled: true });

  onTestFinished(async () => {
    await cdp().send('Emulation.setTouchEmulationEnabled', { enabled: false });
  });

  stubFetch(() => Response.json({ default: null, models: [] }));

  const { screen } = await renderWithQuery(
    <TooltipProvider>
      <Composer
        attachments={[]}
        draft=''
        model={undefined}
        onAttachmentsChange={() => undefined}
        onDraftChange={() => undefined}
        onModelChange={() => undefined}
        onSubmit={() => undefined}
      />
    </TooltipProvider>
  );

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
    <TooltipProvider>
      <Composer
        attachments={Array.from({ length: 7 }, () => ({
          name: 'foo',
          text: 'foo',
          type: 'file' as const,
        }))}
        draft=''
        model={undefined}
        onAttachmentsChange={onAttachmentsChange}
        onDraftChange={() => undefined}
        onModelChange={() => undefined}
        onSubmit={() => undefined}
      />
    </TooltipProvider>
  );

  const clipboardData = new DataTransfer();

  clipboardData.items.add(new File(['bar'], 'bar'));
  clipboardData.items.add(new File(['baz'], 'baz'));

  screen
    .getByLabelText('Message')
    .element()
    .dispatchEvent(
      new ClipboardEvent('paste', {
        bubbles: true,
        cancelable: true,
        clipboardData,
      })
    );

  await expect
    .element(screen.getByText('You can attach up to 8 files'))
    .toBeVisible();

  await screen.getByRole('button', { name: 'Send' }).click();

  await expect
    .element(screen.getByText('You can attach up to 8 files'))
    .not.toBeInTheDocument();

  expect(onAttachmentsChange.mock.calls.map(([update]) => update([]))).toEqual([
    [{ name: 'bar', text: 'bar', type: 'file' }],
  ]);
});

test('pasted text is kept and its picture can be attached', async () => {
  stubFetch(() => Response.json({ default: null, models: [] }));

  const onAttachmentsChange = vi.fn();

  const { screen } = await renderWithQuery(
    <TooltipProvider>
      <Composer
        attachments={[]}
        draft=''
        model={undefined}
        onAttachmentsChange={onAttachmentsChange}
        onDraftChange={() => undefined}
        onModelChange={() => undefined}
        onSubmit={() => undefined}
      />
      <Toaster />
    </TooltipProvider>
  );

  const canvas = new OffscreenCanvas(1, 1);

  canvas.getContext('2d');

  const image = await canvas.convertToBlob();

  const paste = (text: string) => {
    const clipboardData = new DataTransfer();

    clipboardData.setData('text/plain', text);
    clipboardData.items.add(
      new File([image], 'foo.png', { type: 'image/png' })
    );

    return screen
      .getByLabelText('Message')
      .element()
      .dispatchEvent(
        new ClipboardEvent('paste', {
          bubbles: true,
          cancelable: true,
          clipboardData,
        })
      );
  };

  expect([paste('foo.png'), paste('bar')]).toEqual([false, true]);

  await expect.poll(() => onAttachmentsChange.mock.calls.length).toBe(1);

  await screen.getByRole('button', { name: 'Attach image' }).click();

  await expect.poll(() => onAttachmentsChange.mock.calls.length).toBe(2);
});

test('a scan with more pages than there is room for is left out', async () => {
  stubFetch(() => Response.json({ default: null, models: [] }));

  const onAttachmentsChange = vi.fn();

  const attachments = Array.from({ length: 7 }, () => ({
    name: 'foo',
    text: 'foo',
    type: 'file' as const,
  }));

  const { screen } = await renderWithQuery(
    <TooltipProvider>
      <Composer
        attachments={attachments}
        draft=''
        model={undefined}
        onAttachmentsChange={onAttachmentsChange}
        onDraftChange={() => undefined}
        onModelChange={() => undefined}
        onSubmit={() => undefined}
      />
    </TooltipProvider>
  );

  const clipboardData = new DataTransfer();

  clipboardData.items.add(new File([scannedPdf(2)], 'bar.pdf'));

  screen
    .getByLabelText('Message')
    .element()
    .dispatchEvent(
      new ClipboardEvent('paste', {
        bubbles: true,
        cancelable: true,
        clipboardData,
      })
    );

  await expect
    .element(
      screen.getByText(
        'Couldn’t attach bar.pdf because each of its 2 scanned pages counts as a file, and you can attach up to 8 files. Try fewer pages.'
      )
    )
    .toBeVisible();

  expect(
    onAttachmentsChange.mock.calls.map(([update]) => update(attachments))
  ).toEqual([attachments]);
});

test('a message waits for the files still being read', async () => {
  stubFetch(() => Response.json({ default: null, models: [] }));

  const onSubmit = vi.fn();

  const { screen } = await renderWithQuery(
    <TooltipProvider>
      <Composer
        attachments={[]}
        draft='foo'
        model={undefined}
        onAttachmentsChange={() => undefined}
        onDraftChange={() => undefined}
        onModelChange={() => undefined}
        onSubmit={onSubmit}
      />
    </TooltipProvider>
  );

  const text = Promise.withResolvers<string>();

  vi.spyOn(File.prototype, 'text').mockReturnValue(text.promise);

  const clipboardData = new DataTransfer();

  clipboardData.items.add(new File(['bar'], 'bar'));

  const message = screen.getByLabelText('Message');
  const send = screen.getByRole('button', { name: 'Send' });

  await message.click();

  message.element().dispatchEvent(
    new ClipboardEvent('paste', {
      bubbles: true,
      cancelable: true,
      clipboardData,
    })
  );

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

  const { screen } = await renderWithQuery(
    <TooltipProvider>
      <Composer
        attachments={[]}
        draft=''
        model={undefined}
        onAttachmentsChange={() => undefined}
        onDraftChange={() => undefined}
        onModelChange={() => undefined}
        onSubmit={() => undefined}
      />
    </TooltipProvider>
  );

  await screen.getByRole('button', { name: 'Add photos and files' }).click();

  const sheet = screen.getByRole('dialog', { name: 'Add to your message' });

  await expect.element(sheet).toBeVisible();

  expect(
    [...sheet.element().querySelectorAll('button')].map(
      (button) => button.textContent
    )
  ).toEqual(['Add photos and files', 'Add from library']);
});

function stoppable(value: boolean) {
  return (
    <TooltipProvider>
      <Composer
        attachments={[]}
        draft=''
        model={undefined}
        onAttachmentsChange={() => undefined}
        onDraftChange={() => undefined}
        onModelChange={() => undefined}
        onStop={() => undefined}
        onSubmit={() => undefined}
        running={value}
      />
    </TooltipProvider>
  );
}

test('focus moves to the message box when a stopped run ends', async () => {
  stubFetch(() => Response.json({ default: null, models: [] }));

  const { screen } = await renderWithQuery(stoppable(true));

  await screen.getByRole('button', { name: 'Stop' }).click();

  await screen.rerender(stoppable(false));

  expect(document.activeElement).toBe(
    screen.getByLabelText('Message').element()
  );
});

test('enter leaves a draft alone while its blank is selected', async () => {
  stubFetch(() => Response.json({ default: null, models: [] }));

  const onSubmit = vi.fn();

  const { screen } = await renderWithQuery(
    <TooltipProvider>
      <Composer
        attachments={[]}
        draft='foo … bar'
        model={undefined}
        onAttachmentsChange={() => undefined}
        onDraftChange={() => undefined}
        onModelChange={() => undefined}
        onSubmit={onSubmit}
      />
    </TooltipProvider>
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
