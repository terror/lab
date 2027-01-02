import { chatKeys } from '@/lib/data/conversations';
import '@/index.css';
import { createQueryClient } from '@/lib/data/query-client';
import {
  TestChat,
  called,
  emitChat,
  emitDoc,
  openChat,
  painted,
  replied,
  returned,
  answering,
  said,
} from '@/test/chat';
import { sent, stubChat, stubFetch, stubRequestId } from '@/test/helpers';
import * as trace from '@/test/trace';
import { defaultPreferences } from '@lab/protocol/preferences';
import { expect, test, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';

const user = said(1, 'foo');

const reply = replied(2, 'bar');

async function open(entries: object[], shared?: object) {
  stubChat({ shared });

  const { screen } = await openChat();

  emitChat(entries, answering);

  return screen;
}

async function ending(...entries: object[]) {
  const screen = await open([user, ...entries]);

  emitDoc('live', {});

  const alert = screen.getByRole('alert');

  await expect.element(alert).toBeVisible();

  const text = alert.element().textContent;

  await screen.unmount();

  return text;
}

test('a chat moves to the computer you pick', async () => {
  const chat = { computer: 'cloud', forks: [], id: 1, owned: true };

  const fetch = stubFetch(({ pathname }, init) => {
    if (init?.method === 'PATCH') {
      chat.computer = 'mac';

      return new Response(null, { status: 204 });
    }

    const replies: Record<string, object> = {
      '/api/computer': {
        mac: { connected: true, folder: '/foo', name: 'bar' },
        provider: 'baz',
      },
      '/api/conversations/1': chat,
    };

    return Response.json(replies[pathname] ?? { default: null, models: [] });
  });

  const { screen } = await openChat();

  emitChat([user, reply]);

  await screen
    .getByRole('button', { name: 'Computer: Lab’s computer' })
    .click();
  await screen.getByRole('menuitemradio', { name: /^Your Mac/ }).click();

  await expect
    .element(screen.getByRole('button', { name: 'Computer: Your Mac' }))
    .toBeVisible();

  expect(sent(fetch, 'PATCH')).toEqual([
    ['PATCH', '/api/conversations/1', '{"computer":"mac"}'],
  ]);
});

test('an answer that stops early without failing says why', async () => {
  const call = called('foo', 'plan_update');

  expect([
    await ending(replied(2, 'bar', { stopReason: 'length' })),
    await ending(replied(2, [call]), returned(3, call, 'bar')),
  ]).toEqual([
    'Couldn’t finish within the length limit for one answer · the partial answer is kept',
    'Couldn’t finish because this month’s limit was reached · 1 finished step is kept',
  ]);
});

test('a stopped turn ends in place with its status above what to do next', async () => {
  const screen = await open([
    user,
    replied(2, [called('bar', 'web_fetch', { url: 'https://foo.com' })]),
  ]);

  const shown = () =>
    screen.container.querySelector('[data-slot=message][data-align=start]');

  await expect.poll(shown).not.toBeNull();

  const top = shown()?.getBoundingClientRect().top;

  emitDoc('live', { runFailure: { inputs: [], reason: 'aborted', taskId: 3 } });

  await expect.element(screen.getByRole('alert')).toHaveTextContent('Stopped');

  expect({
    actions: [
      ...(shown()?.querySelectorAll('[data-slot=message-footer] button') ?? []),
    ].map((button) => button.getAttribute('aria-label')),
    status: shown()?.querySelector('[role=alert]')?.textContent,
    top: shown()?.getBoundingClientRect().top,
  }).toEqual({
    actions: ['Retry'],
    status: 'Stopped',
    top,
  });
});

async function openShort(
  running: () => boolean,
  summary: Promise<void> = Promise.resolve(),
  served: (running: boolean) => void = () => undefined
) {
  stubFetch(async ({ pathname }) => {
    if (pathname !== '/api/conversations/1') {
      return Response.json({ default: null, models: [] });
    }

    await summary;

    served(running());

    return Response.json({
      forks: [],
      id: 1,
      projectId: null,
      running: running(),
    });
  });

  return openChat(
    <div className='flex h-96 flex-col'>
      <TestChat />
    </div>
  );
}

function below({ clientHeight, scrollHeight, scrollTop }: Element) {
  return scrollHeight - clientHeight - scrollTop;
}

test('a chat stays at its end while its last reply finishes loading', async () => {
  const { screen } = await openShort(() => false);

  emitChat([user, reply]);

  const transcript = screen.getByRole('region', { name: 'Transcript' });

  await expect.element(screen.getByText('bar')).toBeVisible();

  const message = screen.container.querySelector<HTMLElement>(
    '[data-slot=message][data-align=start]'
  );

  message?.style.setProperty('height', '2000px');

  await expect.poll(() => below(transcript.element())).toBe(0);
});

test('a chat takes what you type before its messages load', async () => {
  const { screen } = await openShort(() => false);

  const message = screen.getByLabelText('Message');

  await message.fill('foo');

  await expect.element(message).toHaveValue('foo');
});

test('code in the last replies takes its real height right away', async () => {
  const { screen } = await openShort(() => false);

  emitChat([replied(2, '```\nfoo\n```')]);

  await expect.element(screen.getByText('foo')).toBeVisible();

  const block = screen.container.querySelector('[data-markdown=code-block]');

  expect(block && getComputedStyle(block).contentVisibility).toBe('visible');
});

test('a long reply stays in place when its turn ends', async () => {
  let running = true;

  const summary = Promise.withResolvers<void>();

  const ended = Promise.withResolvers<void>();

  const { client, screen } = await openShort(
    () => running,
    summary.promise,
    (value) => !value && ended.resolve()
  );

  emitChat([user, reply], answering);

  const transcript = screen.getByRole('region', { name: 'Transcript' });

  await expect.element(screen.getByText('bar')).toBeVisible();

  const message = screen.container.querySelector<HTMLElement>(
    '[data-slot=message][data-align=start]'
  );

  summary.resolve();

  await expect
    .poll(() => client.getQueryData(chatKeys.summary(1)))
    .toMatchObject({ running: true });

  message?.style.setProperty('height', '2000px');

  await painted();

  const top = transcript.element().scrollTop;

  running = false;

  emitDoc('live', {});

  await ended.promise;
  await painted();

  expect(transcript.element().scrollTop).toBe(top);
});

test('the room under a short reply closes gradually when its turn ends', async () => {
  let running = true;

  const ended = Promise.withResolvers<void>();

  const { client, screen } = await openShort(
    () => running,
    undefined,
    (value) => !value && ended.resolve()
  );

  emitChat([user, reply], answering);

  await expect.element(screen.getByText('bar')).toBeVisible();

  await expect
    .poll(() => client.getQueryData(chatKeys.summary(1)))
    .toMatchObject({ running: true });

  const room = screen.container.querySelector<HTMLElement>(
    '[data-message-scroller-spacer]'
  );

  room?.removeAttribute('hidden');
  room?.style.setProperty('height', '300px');

  await painted();

  running = false;

  emitDoc('live', {});

  await ended.promise;

  const heights = new Set<number | undefined>();

  await expect
    .poll(() => heights.add(room?.offsetHeight).has(0), { interval: 16 })
    .toBe(true);

  expect(heights.size).toBeGreaterThan(2);
});

async function openFrom(down: boolean) {
  await page.viewport(1024, 768);

  const client = createQueryClient();

  client.setDefaultOptions({
    queries: { ...client.getDefaultOptions().queries, retryDelay: 0 },
  });

  const server = { down };

  stubFetch(({ pathname }) => {
    if (server.down) {
      return Response.json({ error: 'foo' }, { status: 502 });
    }

    if (pathname === '/api/conversations/1') {
      return Response.json({ forks: [], projectId: null, title: 'bar' });
    }

    return Response.json({});
  });

  return {
    server,
    ...(await openChat(undefined, { client })),
  };
}

test('a chat stays open when a refresh fails', async () => {
  const { client, screen, server } = await openFrom(false);

  await expect
    .element(screen.getByRole('heading', { name: 'bar' }))
    .toBeInTheDocument();

  server.down = true;

  await client.refetchQueries();
  await painted();

  await expect
    .element(screen.getByRole('heading', { name: 'bar' }))
    .toBeInTheDocument();
  await expect
    .element(screen.getByText('This chat isn’t available'))
    .not.toBeInTheDocument();
});

test('a chat that fails to load can be retried', async () => {
  const { screen, server } = await openFrom(true);

  await expect
    .element(screen.getByText('Couldn’t load this chat'))
    .toBeInTheDocument();

  server.down = false;

  await screen.getByRole('button', { name: 'Retry' }).click();

  await expect
    .element(screen.getByRole('heading', { name: 'bar' }))
    .toBeInTheDocument();
});

test('a shared chat names people once and says who Lab answers', async () => {
  const author = { id: 'baz', name: 'baz bob' };

  const wrote = (id: number, asked: boolean, text: string) =>
    said(id, text, { data: { asked, author, text } });

  const screen = await open(
    [
      wrote(1, false, 'foo @baz'),
      wrote(2, true, '@Lab qux'),
      replied(3, 'bar'),
    ],
    { owner: null, people: [{ ...author, image: null }] }
  );

  await expect.element(screen.getByText('bar', { exact: true })).toBeVisible();

  expect(
    [...screen.container.querySelectorAll('[data-slot=message]')].map(
      (message) => ({
        faces: message.querySelectorAll('[data-slot=avatar]').length,
        mention: message.querySelector('[data-slot=mention]')?.textContent,
        named: message.querySelectorAll('time').length,
        text: message.textContent.replace(
          message.querySelector('time')?.textContent ?? '',
          ''
        ),
      })
    )
  ).toEqual([
    { faces: 1, mention: '@baz', named: 1, text: 'Bbazfoo @baz' },
    { faces: 0, mention: '@Lab', named: 0, text: 'baz bob@Lab qux' },
    { faces: 0, mention: undefined, named: 0, text: 'Lab answering bazbar\n' },
  ]);
});

test('Lab can be asked about a message that didn’t ask it', async () => {
  const author = { id: 'baz', name: 'baz' };

  const screen = await open(
    [
      { ...user, data: { asked: true, author, text: '@Lab foo' } },
      { ...user, data: { asked: false, author, text: '> bar\n\nqux' }, id: 2 },
    ],
    { owner: null, people: [{ ...author, image: null }] }
  );

  const requestId = stubRequestId();

  await screen
    .getByLabelText('Transcript')
    .getByRole('button', { name: 'Ask Lab' })
    .click();

  await expect
    .poll(() =>
      sent(vi.mocked(fetch), 'POST').filter(
        (request) => request[1] === '/api/conversations/1/messages'
      )
    )
    .toEqual([
      [
        'POST',
        '/api/conversations/1/messages',
        JSON.stringify({
          attachments: [],
          content: '> qux\n\n@Lab',
          requestId,
          steer: true,
        }),
      ],
    ]);
});

test('a reply opens the trace of its own run', async () => {
  await page.viewport(1280, 800);

  const replies: Record<string, object> = {
    '/api/conversations/1': { forks: [], id: 1, owned: true },
    '/api/conversations/1/trace': {
      ending: null,
      running: false,
      steps: [
        trace.message(1),
        trace.model(2, [], { text: 'bar' }),
        trace.message(3),
        trace.model(6, [], { text: 'bar' }),
      ],
    },
    '/api/preferences': {
      preferences: { ...defaultPreferences, developerMode: true },
    },
  };

  stubFetch(({ pathname }) =>
    Response.json(replies[pathname] ?? { default: null, models: [] })
  );

  const { screen } = await openChat();

  emitChat([user, reply, said(3, 'foo'), replied(6, 'bar')]);

  await screen.getByRole('button', { name: 'More' }).last().click();
  await screen.getByRole('menuitem', { name: 'View trace' }).click();

  await expect
    .element(screen.getByRole('heading', { name: 'Replied in 4s' }))
    .toBeVisible();
});

test('the up arrow in an empty message box edits your last message', async () => {
  stubChat({});

  const { screen } = await openChat();

  emitChat([user, reply, said(3, 'baz'), replied(4, 'qux')]);

  const composer = screen.getByRole('textbox', { name: 'Message' }).last();

  await composer.fill('a');
  await userEvent.keyboard('{ArrowUp}');

  const form = screen.getByRole('form', { name: 'Edit message' });

  await expect.element(form).not.toBeInTheDocument();

  await composer.fill('');
  await userEvent.keyboard('{ArrowUp}');

  const edit = form.getByRole('textbox', { name: 'Message' });

  await expect.element(edit).toHaveFocus();
  await expect.element(edit).toHaveValue('baz');

  await userEvent.keyboard('{Escape}');

  await expect.element(form).not.toBeInTheDocument();
  await expect.element(composer).toHaveFocus();
});
