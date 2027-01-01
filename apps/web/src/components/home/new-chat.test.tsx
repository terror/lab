import '@/index.css';
import { tryPrompt } from '@/lib/data/capabilities';
import { peopleQueryOptions } from '@/lib/data/people';
import { homeSamples } from '@/lib/data/samples';
import { glideOrigin } from '@/lib/feel/glide';
import { readStored, setStorageUser } from '@/lib/storage';
import type { Performer } from '@/scenes/scene';
import { sceneFor } from '@/scenes/scenes';
import { connector } from '@/test/connectors';
import {
  drag,
  emulateTouch,
  renderWithQuery,
  sent,
  stubFetch,
  stubRequestId,
} from '@/test/helpers';
import { type Welcome, defaultPreferences } from '@lab/protocol/preferences';
import {
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
} from '@tanstack/react-router';
import { expect, onTestFinished, test, vi } from 'vitest';
import { userEvent } from 'vitest/browser';
import { z } from 'zod';

import { NewChat } from './new-chat';

vi.mock('@/scenes/scenes', () => ({ sceneFor: vi.fn() }));

function finished(id: number) {
  return {
    finishedAt: new Date().toISOString(),
    id,
    preview: 'bar',
    scheduled: false,
    title: `foo ${id}`,
  };
}

const model = {
  contextWindow: 1,
  defaultLevel: 'off',
  id: 'foo',
  input: ['text'],
  maker: 'bar',
  name: 'foo',
  provider: 'bar',
  providerName: 'bar',
  thinkingLevels: ['off'],
};

const returning = [{ id: 9, projectId: null, title: 'qux' }];

const question = {
  callId: 'corge',
  kind: 'question',
  options: ['grault', 'garply'],
  question: 'waldo',
};

function asking(ask: object) {
  return { ask, id: 2, title: 'baz' };
}

function settle() {
  return new Promise((resolve) => {
    setTimeout(resolve, 450);
  });
}

async function renderHome({
  admin = false,
  apps = [],
  capabilities = { tried: {} },
  chats = [],
  connectors = [],
  household = {},
  people,
  start = () => Response.json({ id: 1 }, { status: 201 }),
  temporary,
  unread = () => Response.json({ chats: [], runs: [], waiting: [] }),
  user = 'foo',
  welcome = 'none',
}: {
  admin?: boolean;
  apps?: object[];
  capabilities?: object;
  chats?: object[];
  connectors?: object[];
  household?: object;
  people?: string[];
  start?: () => Response | Promise<Response>;
  temporary?: true;
  unread?: () => Response | Promise<Response>;
  user?: string;
  welcome?: Welcome;
} = {}) {
  window.localStorage.setItem(
    'lab:foo:preferences',
    JSON.stringify(defaultPreferences)
  );

  const responses: Record<string, unknown> = {
    '/api/capabilities': capabilities,
    '/api/connectors': { connectors },
    '/api/conversations': { conversations: chats, next: null },
    '/api/conversations/home': { apps },
    '/api/conversations/people': {
      people: [{ id: 'bar', image: null, name: 'bar' }],
    },
    '/api/models': { default: null, models: [model] },
    '/api/preferences': { preferences: { ...defaultPreferences, welcome } },
    '/api/people': household,
    '/api/profile': { admin },
  };

  const fetch = stubFetch(({ pathname }, init) => {
    if (init?.method === 'POST' && pathname === '/api/conversations') {
      return start();
    }

    if (pathname === '/api/conversations/unread') {
      return unread();
    }

    return pathname in responses
      ? Response.json(responses[pathname])
      : new Response(null, { status: 204 });
  });

  const rootRoute = createRootRoute();

  const router = createRouter({
    history: createMemoryHistory(),
    routeTree: rootRoute.addChildren(
      ['/', '/c/$id'].map((path) =>
        createRoute({
          component: () => (
            <div className='flex h-screen flex-col'>
              <NewChat
                people={people}
                temporary={temporary}
                user={{ id: user }}
              />
            </div>
          ),
          getParentRoute: () => rootRoute,
          path,
        })
      )
    ),
  });

  const { client, screen } = await renderWithQuery(
    <RouterProvider router={router} />
  );

  return { fetch, client, screen };
}

async function homeMark(user?: string) {
  const { screen } = await renderHome({ user });

  await expect.element(screen.getByRole('heading')).toBeVisible();

  const state = screen.container
    .querySelector('[data-slot=live-mark]')
    ?.getAttribute('data-state');

  await screen.unmount();

  return state;
}

test('the mark assembles on the first visit of a session and rests after', async () => {
  const states = [];

  for (const _ of [1, 2]) {
    states.push(await homeMark());
  }

  expect(states).toEqual(['assemble', 'idle']);
});

test('the next user in the same tab gets a first visit of their own', async () => {
  const states = [];

  for (const user of ['foo', 'bar']) {
    setStorageUser(user);

    states.push(await homeMark(user));
  }

  expect(states).toEqual(['assemble', 'assemble']);
});

test('the first home visit of a new day in the same tab is a first visit', async () => {
  vi.useFakeTimers({ toFake: ['Date'] });

  const states = [];

  try {
    for (const day of [16, 18]) {
      vi.setSystemTime(new Date(2026, 10, day, 9));

      states.push(await homeMark());
    }
  } finally {
    vi.useRealTimers();
  }

  expect(states).toEqual(['assemble', 'assemble']);
});

const fresh = {
  fresh: true,
  ready: { images: true, web: true },
  tried: {},
};

test('apps kept on home open from it, in place of the samples', async () => {
  const { screen } = await renderHome({
    capabilities: fresh,
    apps: [
      {
        artifactId: 'bar',
        conversationId: 1,
        spots: { phone: null, wide: null },
        title: 'foo',
      },
    ],
  });

  await expect
    .element(screen.getByRole('link', { name: 'foo' }))
    .toHaveAttribute('href', '/apps/1/bar');

  await settle();

  expect(
    screen.getByRole('button', { name: /^Put pre-rinsing/ }).query()
  ).toBeNull();
});

test('the greeting stays the same throughout a session', async () => {
  vi.useFakeTimers({ toFake: ['Date'] });

  const greetings = [];

  try {
    for (const hour of [14, 20]) {
      vi.setSystemTime(new Date(2026, 10, 18, hour));

      const { screen } = await renderHome();

      await expect.element(screen.getByRole('heading')).toBeVisible();

      greetings.push(screen.getByRole('heading').element().textContent);

      await screen.unmount();
    }
  } finally {
    vi.useRealTimers();
  }

  expect(greetings).toEqual([
    'What are we working on?',
    'What are we working on?',
  ]);
});

test('home steps aside and holds the composer in place while a chat starts', async () => {
  const started = Promise.withResolvers<Response>();

  const { screen } = await renderHome({ start: () => started.promise });

  await screen.getByLabelText('Message').fill('foo');
  await screen.getByRole('button', { name: 'Send' }).click();

  const greeting = screen.getByRole('heading').element().parentElement;

  await expect
    .poll(() => greeting && getComputedStyle(greeting).opacity)
    .toBe('0');

  expect(glideOrigin('chat')).toBeTypeOf('number');

  started.resolve(new Response(null, { status: 500 }));

  await expect
    .poll(() => greeting && getComputedStyle(greeting).opacity)
    .toBe('1');
});

test('trying a prompt drafts it and selects its blank', async () => {
  const { screen } = await renderHome();

  await expect.element(screen.getByLabelText('Message')).toBeVisible();

  tryPrompt('foo … bar');

  const message = screen.getByLabelText('Message').element();

  await expect.poll(() => document.activeElement).toBe(message);

  expect(
    message instanceof HTMLTextAreaElement && [
      message.selectionStart,
      message.selectionEnd,
    ]
  ).toEqual([4, 5]);
});

test('picking a sample writes it in the message box and the samples step aside', async () => {
  const { fetch, screen } = await renderHome({ capabilities: fresh });

  const away = () => screen.container.querySelectorAll('[inert] ul').length;

  await screen.getByRole('button', { name: /^Put pre-rinsing/ }).click();

  const message = screen.getByLabelText('Message');

  await expect.element(message).toHaveFocus();
  await expect
    .element(message)
    .toHaveValue(homeSamples(fresh.ready)[2]?.prompt);

  expect(away()).toBe(1);
  expect(sent(fetch, 'POST')).toEqual([]);

  await message.clear();

  await expect.poll(away).toBe(0);
});

async function homeLinks(
  admin: boolean,
  people = [{}],
  invites: object[] = []
) {
  const { client, screen } = await renderHome({
    admin,
    capabilities: fresh,
    household: { invites, people, removed: [] },
    welcome: 'seen',
  });

  await expect
    .element(screen.getByRole('link', { name: 'add a connector' }))
    .toBeVisible();

  await expect
    .poll(() => client.getQueryState(peopleQueryOptions.queryKey)?.status)
    .toBe(admin ? 'success' : 'pending');

  const shown = screen.getByRole('link').elements();

  await screen.unmount();

  return shown.map((link) => link.getAttribute('href'));
}

test('only an admin on their own is offered to invite people', async () => {
  const connect = '/welcome?step=connect';

  expect(await homeLinks(true)).toEqual([connect, '/welcome?step=invite']);
  expect(await homeLinks(false)).toEqual([connect]);
  expect(await homeLinks(true, [{}, {}])).toEqual([connect]);
  expect(await homeLinks(true, [{}], [{}])).toEqual([connect]);
});

test('people who came through the welcome get its starters and a way to connect', async () => {
  const { screen } = await renderHome({
    capabilities: fresh,
    connectors: [{ ...connector, state: { kind: 'unauthorized' } }],
    welcome: 'seen',
  });

  await expect
    .element(screen.getByRole('button', { name: /^Dinners for the week/ }))
    .toBeVisible();

  await expect
    .element(screen.getByRole('link', { name: 'add a connector' }))
    .toHaveAttribute('href', '/welcome?step=connect');
});

test('home is ready to type in', async () => {
  const { screen } = await renderHome();

  const message = screen.getByLabelText('Message');

  await expect.element(message).toHaveFocus();

  message.element().blur();

  await userEvent.keyboard('foo');

  await expect.element(message).toHaveValue('foo');
});

test('a file dropped anywhere on home is attached', async () => {
  const { screen } = await renderHome();

  await expect.element(screen.getByRole('heading')).toBeVisible();

  drag('dragover', screen.getByRole('heading').element(), 'foo.txt');

  await expect
    .element(screen.getByText('Drop to add to your message'))
    .toBeVisible();

  drag('drop', screen.getByRole('heading').element(), 'foo.txt');

  await expect
    .element(screen.getByRole('button', { name: 'Remove foo.txt' }))
    .toBeVisible();
});

test('home leaves the keyboard down on touch screens', async () => {
  await emulateTouch();

  const { screen } = await renderHome();

  await expect.element(screen.getByLabelText('Message')).toBeVisible();

  expect(document.activeElement).toBe(document.body);
});

test('home shows only the mark, the greeting and the message box, even with news', async () => {
  const { screen } = await renderHome({
    chats: returning,
    unread: () =>
      Response.json({
        chats: [finished(1)],
        runs: [{ id: 3, startedAt: new Date().toISOString(), title: 'quux' }],
        waiting: [asking(question)],
      }),
  });

  await expect.element(screen.getByRole('heading')).toBeVisible();

  await settle();

  expect(
    ['foo 1', 'bar', 'baz', 'quux', 'waldo', 'qux'].filter((text) =>
      screen.container.textContent?.includes(text)
    )
  ).toEqual([]);

  expect(screen.container.querySelector('canvas')).toBeNull();
});

function stageScene() {
  onTestFinished(() => {
    vi.mocked(sceneFor).mockReset();
  });

  const performer = {
    cue: vi.fn<Performer['cue']>(),
    draw: vi.fn<Performer['draw']>(),
    step: vi.fn<Performer['step']>(),
  };

  vi.mocked(sceneFor).mockReturnValue({
    label: 'foo',
    load: async () => () => performer,
    outfit: { name: 'bar', pieces: [] },
    season: { from: 101, to: 1231 },
  });

  return performer;
}

test('a scene dresses the flask, knows where the message box is, and hears typing and sending', async () => {
  vi.useFakeTimers({ now: new Date(2026, 6, 1), toFake: ['Date'] });

  const { cue, step } = stageScene();

  const { screen } = await renderHome({
    start: () => new Promise<Response>(() => {}),
  });

  const rect = (slot: string) =>
    screen.container
      .querySelector(`[data-slot=${slot}]`)
      ?.getBoundingClientRect() ?? new DOMRect();

  await expect.poll(() => step.mock.calls.length).toBeGreaterThan(0);

  await screen.getByLabelText('Message').fill('foo');
  await screen.getByRole('button', { name: 'Send' }).click();

  await expect
    .poll(() => cue.mock.calls.map(([name]) => name))
    .toEqual(['type', 'send']);

  const box = rect('composer-box');
  expect(screen.container.querySelector('[data-outfit=bar]')).not.toBeNull();

  const scene = rect('scene');

  expect(cue.mock.lastCall?.[1].box).toEqual({
    height: box.height,
    left: box.left - scene.left,
    top: box.top - scene.top,
    width: box.width,
  });
});

test('home keeps working when its scene breaks', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {});

  const { cue, step } = stageScene();

  cue.mockImplementation(() => {
    throw new Error('foo');
  });

  const { screen } = await renderHome();

  await expect.poll(() => step.mock.calls.length).toBeGreaterThan(0);

  await screen.getByLabelText('Message').fill('foo');

  await expect.poll(() => screen.container.querySelector('canvas')).toBeNull();

  await expect.element(screen.getByLabelText('Message')).toHaveValue('foo');
});

test('a shared new chat has no scene', async () => {
  stageScene();

  const { screen } = await renderHome({ people: ['bar'] });

  await expect.element(screen.getByRole('heading')).toBeVisible();

  expect(screen.container.querySelector('canvas')).toBeNull();
});

test('a shared chat says who is in it and starts with them', async () => {
  const { fetch, screen } = await renderHome({ people: ['bar'] });

  await expect
    .element(
      screen.getByText(
        'bar can read and write in this chat. Lab answers when someone writes @Lab, and won’t use your memories, files, or connectors in it.'
      )
    )
    .toBeVisible();

  await expect.element(screen.getByRole('textbox')).toHaveFocus();

  const requestId = stubRequestId();

  await screen.getByRole('textbox').fill('baz');
  await screen.getByRole('button', { name: 'Send' }).click();

  await expect
    .poll(() => sent(fetch, 'POST'))
    .toEqual([
      [
        'POST',
        '/api/conversations',
        JSON.stringify({
          content: 'baz',
          people: ['bar'],
          attachments: [],
          requestId,
        }),
      ],
    ]);
});

test('a temporary chat starts as one and leaves no draft behind', async () => {
  const { fetch, screen } = await renderHome({ temporary: true });

  await expect
    .element(screen.getByRole('heading', { name: 'Temporary chat' }))
    .toBeVisible();

  const requestId = stubRequestId();

  await screen.getByRole('textbox').fill('baz');
  await screen.getByRole('button', { name: 'Send' }).click();

  await expect
    .poll(() => sent(fetch, 'POST'))
    .toEqual([
      [
        'POST',
        '/api/conversations',
        JSON.stringify({
          content: 'baz',
          temporary: true,
          attachments: [],
          requestId,
        }),
      ],
    ]);

  await screen.getByRole('textbox').fill('qux');

  const stored = JSON.stringify(window.localStorage);

  await screen.unmount();

  expect([
    stored.includes('qux'),
    readStored('draft:temporary', z.string(), ''),
  ]).toEqual([false, '']);
});
