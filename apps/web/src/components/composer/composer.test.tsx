import '@/index.css';
import { Toaster } from '@/components/ui/sonner';
import type { Attachment } from '@/lib/data/attachments';
import { reloadWindow } from '@/lib/reload';
import { composer, files, paste } from '@/test/composer';
import {
  emulateTouch,
  renderWithQuery,
  sentPaths,
  stubFetch,
} from '@/test/helpers';
import { useState } from 'react';
import { expect, test, vi } from 'vitest';
import { userEvent } from 'vitest/browser';

vi.mock('@/components/composer/library-picker', () => {
  throw new Error('foo');
});

vi.mock('@/lib/reload', () => ({ reloadWindow: vi.fn<() => void>() }));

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

test('a draft can be sent during a run, and the run stopped', async () => {
  stubFetch(() => Response.json({ default: null, models: [] }));

  const onStop = vi.fn();
  const onSubmit = vi.fn();

  const { screen } = await renderWithQuery(
    composer({ draft: 'foo', onStop, onSubmit, running: true })
  );

  for (const name of ['Send', 'Stop']) {
    await screen.getByRole('button', { name }).click();
  }

  expect({
    buttons: [...screen.container.querySelectorAll('button')].map(
      (button) => button.getAttribute('aria-label') ?? button.textContent
    ),
    sent: onSubmit.mock.calls,
    stops: onStop.mock.calls.length,
  }).toEqual({
    buttons: ['Add to your message', 'Stop', 'Send'],
    sent: [['foo']],
    stops: 1,
  });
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
  stubFetch(() =>
    Response.json({ default: null, items: [], models: [], next: null })
  );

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

const at = new Date(0).toISOString();

const library = {
  conversation: { id: 1, title: 'foo' },
  createdAt: at,
  id: 1,
  kind: 'file',
  mimeType: 'text/plain',
  name: 'bar.txt',
  preview: null,
  size: 3,
  upload: null,
};

function stubThings() {
  const replies: Record<string, unknown> = {
    '/api/connectors': {
      connectors: [
        { enabled: true, id: 5, name: 'Bob', state: { kind: 'connected' } },
        { enabled: false, id: 6, name: 'Baz', state: { kind: 'off' } },
      ],
    },
    '/api/conversations': {
      conversations: [
        { id: 2, shared: false, title: 'Bar plans' },
        { id: 3, shared: true, title: 'Bar shared' },
        { id: 7, shared: false, title: 'Bar here' },
      ],
      next: null,
    },
    '/api/library': { items: [library], next: null },
    '/api/library/apps': {
      apps: [
        { artifactId: 'baz', conversationId: 4, title: 'Qux', updatedAt: at },
      ],
    },
    '/api/models': { default: null, models: [] },
    '/api/projects': { projects: [{ chats: 1, id: 8, name: 'Foo' }] },
    '/api/search': {
      apps: [],
      chats: [
        { id: 9, readable: true, title: 'Old bar', updatedAt: at },
        { id: 10, readable: false, title: 'Bar shut', updatedAt: at },
      ],
      files: [],
      projects: [],
      schedules: [],
    },
  };

  stubFetch(({ pathname }) =>
    pathname === '/api/library/1'
      ? new Response('foo')
      : Response.json(replies[pathname] ?? {})
  );
}

function Pointing({
  onSend,
  ...props
}: Parameters<typeof composer>[0] & {
  onSend?: (attachments: Attachment[]) => void;
}) {
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [draft, setDraft] = useState('');

  return composer({
    attachments,
    commandContext: { conversationId: 7 },
    draft,
    onAttachmentsChange: setAttachments,
    onDraftChange: setDraft,
    onSubmit: () => onSend?.(attachments),
    ...props,
  });
}

function optionNames() {
  return [...document.querySelectorAll('[role=option]')].map(
    (option) => option.querySelector('.font-medium')?.textContent
  );
}

test('typing @ points at a chat from the list or a search, until its name is deleted', async () => {
  stubThings();

  const onSend = vi.fn();

  const { screen } = await renderWithQuery(<Pointing onSend={onSend} />);

  const message = screen.getByLabelText('Message');

  await message.click();
  await userEvent.keyboard('@');

  await expect
    .poll(optionNames)
    .toEqual([
      'bar.txt',
      'Bar plans',
      'Qux',
      'Files',
      'Chats',
      'Apps',
      'Projects',
      'Connected',
    ]);

  await screen.getByRole('option', { name: 'Chats' }).click();
  await expect.poll(optionNames).toEqual(['Back', 'Bar plans']);
  await userEvent.keyboard('{Backspace}');
  await expect.poll(() => optionNames().length).toBe(8);

  await userEvent.keyboard('old');
  await expect.poll(optionNames).toEqual(['Old bar']);
  await userEvent.keyboard('{Enter}@bar p');
  await expect.poll(optionNames).toEqual(['Bar plans']);
  await userEvent.keyboard('{Enter}');

  await expect.element(message).toHaveValue('@Old bar @Bar plans ');

  expect(
    [...screen.container.querySelectorAll('[data-slot=draft-marks] span')].map(
      ({ textContent }) => textContent
    )
  ).toEqual(['@Old bar', '@Bar plans']);

  await userEvent.keyboard('{Backspace}{Backspace}{Escape}{Enter}');

  expect(onSend.mock.calls).toEqual([
    [[{ id: 9, kind: 'chat', name: 'Old bar', type: 'pointer' }]],
  ]);
});

test('pointing at a file attaches it, and others here are only offered files', async () => {
  stubThings();

  const { screen } = await renderWithQuery(<Pointing othersHere />);

  await screen.getByLabelText('Message').click();
  await userEvent.keyboard('@');
  await expect.poll(optionNames).toEqual(['bar.txt']);
  await userEvent.keyboard('{Enter}');

  await expect
    .element(screen.getByRole('button', { name: 'Remove bar.txt' }))
    .toBeVisible();

  await expect
    .element(screen.getByLabelText('Message'))
    .toHaveValue('@bar.txt ');
});

function Slashing({
  initial = '',
  ...props
}: Parameters<typeof composer>[0] & { initial?: string }) {
  const [draft, setDraft] = useState(initial);
  const [skill, setSkill] = useState<string>();

  return composer({
    draft,
    onDraftChange: setDraft,
    onSkillChange: setSkill,
    skill,
    ...props,
  });
}

function stubSlash() {
  const replies: Record<string, unknown> = {
    '/api/capabilities': { ready: { images: false, web: false } },
    '/api/models': {
      default: null,
      models: [
        {
          id: 'foo',
          maker: 'bar',
          name: 'Foo',
          provider: 'bar',
          thinkingLevels: ['off'],
        },
      ],
    },
    '/api/skills': {
      skills: ['baz', 'bob'].map((name) => ({
        description: 'foo',
        id: name,
        name,
      })),
    },
  };

  return stubFetch(({ pathname }) =>
    pathname.endsWith('/compact')
      ? new Response(null, { status: 202 })
      : Response.json(replies[pathname] ?? {})
  );
}

function shownOptions() {
  return [...document.querySelectorAll('[role=option]')].map(
    ({ textContent }) => textContent
  );
}

test('typing / runs an action, by its name or its old command', async () => {
  const fetch = stubSlash();

  const { screen } = await renderWithQuery(
    <Slashing commandContext={{ conversationId: 7, lastReply: 'foo' }} />
  );

  const message = screen.getByLabelText('Message');

  await message.click();
  await userEvent.keyboard('/');

  await expect
    .poll(shownOptions)
    .toEqual([
      'bazfoo',
      'bobfoo',
      'Summarize this chatMakes room when a chat gets long',
      'Copy the last answer',
    ]);

  await userEvent.keyboard('compact{Enter}');

  await expect
    .poll(() => sentPaths(fetch, 'POST'))
    .toEqual(['/api/conversations/7/compact']);

  await expect.element(message).toHaveValue('');
});

test('typing / inside a message offers only skills, and shows the one picked', async () => {
  stubSlash();

  const { screen } = await renderWithQuery(
    <Slashing initial='foo ' starters />
  );

  const message = screen.getByLabelText('Message');

  await message.click();
  await userEvent.keyboard('{End}/');
  await expect.poll(shownOptions).toEqual(['bazfoo', 'bobfoo']);
  await userEvent.keyboard('{ArrowDown}{Enter}');

  await expect
    .element(screen.getByRole('button', { name: 'Remove bob' }))
    .toBeVisible();

  await expect.element(message).toHaveValue('foo ');
  await expect.element(message).toHaveFocus();
});

test('a new chat offers ideas after /, and one fills the message', async () => {
  stubSlash();

  const { screen } = await renderWithQuery(<Slashing starters />);

  await screen.getByLabelText('Message').click();
  await userEvent.keyboard('/every');
  await expect.poll(shownOptions).toEqual(['Run something every morning']);
  await userEvent.keyboard('{Enter}');

  await expect
    .element(screen.getByLabelText('Message'))
    .toHaveValue('Every weekday at 8am, …');
});

test('arrow keys move through the menu, and escape closes it until the next /', async () => {
  stubSlash();

  const { screen } = await renderWithQuery(<Slashing />);

  const message = screen.getByLabelText('Message');

  const current = () => {
    const id = message.element().getAttribute('aria-activedescendant');

    return id === null ? undefined : document.getElementById(id)?.textContent;
  };

  await message.click();
  await userEvent.keyboard('/');
  await expect.poll(shownOptions).toEqual(['bazfoo', 'bobfoo']);

  const seen = [current()];

  for (const keys of [
    '{ArrowUp}',
    '{ArrowDown}',
    '{Escape}',
    'b',
    '{Backspace}{Backspace}/',
  ]) {
    await userEvent.keyboard(keys);
    seen.push(current());
  }

  expect(seen).toEqual([
    'bazfoo',
    'bobfoo',
    'bazfoo',
    undefined,
    undefined,
    'bazfoo',
  ]);
});

test('Enter sends a / that names nothing, or only might', async () => {
  stubSlash();

  const onSubmit = vi.fn();

  const { screen } = await renderWithQuery(<Slashing onSubmit={onSubmit} />);

  await screen.getByLabelText('Message').click();
  await userEvent.keyboard('/foo');

  await expect
    .element(
      screen.getByText(
        'No skill or action called “foo”. Enter sends it as you typed it.'
      )
    )
    .toBeVisible();

  await userEvent.keyboard('{Enter}{Backspace}{Backspace}{Backspace}az');
  await expect.poll(shownOptions).toEqual(['bazfoo']);
  await userEvent.keyboard('{Enter}');

  expect(onSubmit.mock.calls).toEqual([['/foo'], ['/az']]);
});

test('changing the model after / hands back the keyboard', async () => {
  stubSlash();

  const { screen } = await renderWithQuery(
    <Slashing model={{ id: 'foo', provider: 'bar' }} />
  );

  const message = screen.getByLabelText('Message');

  await message.click();
  await userEvent.keyboard('/model');
  await expect.poll(shownOptions).toEqual(['Change the modelNow Foo']);
  await userEvent.keyboard('{Enter}');

  await expect
    .element(screen.getByRole('menuitemradio', { name: 'Foo' }))
    .toBeVisible();

  await userEvent.keyboard('{Escape}');
  await expect.element(message).toHaveFocus();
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

test('adding from the library after Lab updates reloads the page', async () => {
  stubFetch(() => Response.json({ items: [], models: [], next: null }));

  const { screen } = await renderWithQuery(composer());

  await screen.getByRole('button', { name: 'Add to your message' }).click();
  await screen.getByRole('menuitem', { name: 'Add from library' }).click();

  await expect.poll(() => vi.mocked(reloadWindow)).toHaveBeenCalledOnce();
});
