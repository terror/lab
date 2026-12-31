import { TooltipProvider } from '@/components/ui/tooltip';
import { artifactIdParam } from '@/lib/data/artifact-ids';
import { createQueryClient } from '@/lib/data/query-client';
import type { ListedActivity } from '@lab/protocol/activity';
import type { Flags } from '@lab/protocol/preferences';
import { type QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
} from '@tanstack/react-router';
import type { ReactNode } from 'react';
import { onTestFinished, vi } from 'vitest';
import { render, renderHook } from 'vitest-browser-react';
import { cdp } from 'vitest/browser';

export function requestUrl(input: RequestInfo | URL) {
  return new URL(
    input instanceof Request ? input.url : input.toString(),
    window.location.href
  );
}

export function stubFetch(
  handler: (url: URL, init?: RequestInit) => Response | Promise<Response>
) {
  return vi
    .spyOn(window, 'fetch')
    .mockImplementation(async (input, init) =>
      handler(requestUrl(input), init)
    );
}

export function fetchedPaths(fetch: ReturnType<typeof stubFetch>) {
  return fetch.mock.calls.map(([input]) => {
    const url = requestUrl(input);

    return `${url.pathname}${url.search}`;
  });
}

export function sent(
  fetch: ReturnType<typeof stubFetch>,
  ...methods: string[]
) {
  return fetch.mock.calls.flatMap(([input, init]) =>
    init?.method && methods.includes(init.method)
      ? [[init.method, requestUrl(input).pathname, init.body]]
      : []
  );
}

export function sentPaths(fetch: ReturnType<typeof stubFetch>, method: string) {
  return sent(fetch, method).map(([, path]) => path);
}

export function stubRequestId() {
  const requestId = '00000000-0000-4000-8000-000000000000';

  vi.spyOn(crypto, 'randomUUID').mockReturnValue(requestId);

  return requestId;
}

export function stubPreferences(flags: Flags = {}) {
  return stubFetch(() =>
    Response.json({
      preferences: {
        chatSort: 'activity',
        flags,
        lineNumbers: false,
        theme: 'dark',
      },
    })
  );
}

export function stubChat({
  running = false,
  shared,
}: { running?: boolean; shared?: object } = {}) {
  return stubFetch(({ pathname }) =>
    Response.json(
      pathname === '/api/conversations/1'
        ? { forks: [], id: 1, projectId: null, running, shared }
        : { default: null, models: [] }
    )
  );
}

export function hide(hidden: boolean) {
  vi.spyOn(document, 'hidden', 'get').mockReturnValue(hidden);
  vi.spyOn(document, 'visibilityState', 'get').mockReturnValue(
    hidden ? 'hidden' : 'visible'
  );

  document.dispatchEvent(new Event('visibilitychange'));
}

export function captureFrame(title?: string) {
  const ports: MessagePort[] = [];

  vi.spyOn(
    HTMLIFrameElement.prototype,
    'contentWindow',
    'get'
  ).mockImplementation(function (this: HTMLIFrameElement) {
    return Object.assign(Object.create(Window.prototype), {
      postMessage: (
        _message: unknown,
        _origin: string,
        transfer: MessagePort[]
      ) => {
        if (title === undefined || this.title === title) {
          ports.push(...transfer);
        }
      },
    });
  });

  return ports;
}

export async function reduceMotion() {
  await cdp().send('Emulation.setEmulatedMedia', {
    features: [{ name: 'prefers-reduced-motion', value: 'reduce' }],
  });

  onTestFinished(async () => {
    await cdp().send('Emulation.setEmulatedMedia', {
      features: [{ name: 'prefers-reduced-motion', value: '' }],
    });
  });
}

export async function emulateTouch() {
  await cdp().send('Emulation.setTouchEmulationEnabled', { enabled: true });

  onTestFinished(async () => {
    await cdp().send('Emulation.setTouchEmulationEnabled', { enabled: false });
  });
}

export function listedChat(id: number, title: string) {
  return {
    activity: 'idle' as ListedActivity,
    id,
    pinned: false,
    projectId: null,
    running: false,
    title,
    unread: false,
    waiting: false,
  };
}

function wrapper(client: QueryClient) {
  return ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>
      <TooltipProvider>{children}</TooltipProvider>
    </QueryClientProvider>
  );
}

function quickClient() {
  const client = createQueryClient();
  const { queries } = client.getDefaultOptions();

  client.setDefaultOptions({ queries: { ...queries, retryDelay: 0 } });

  return client;
}

export async function renderWithQuery(ui: ReactNode, client = quickClient()) {
  const screen = await render(ui, { wrapper: wrapper(client) });

  return { client, screen };
}

function routeParams({ artifactId, ...ids }: Record<string, string>) {
  return {
    ...(artifactId !== undefined && {
      artifactId: artifactIdParam(artifactId),
    }),
    ...Object.fromEntries(
      Object.entries(ids).map(([name, id]) => [
        name,
        /^\d+$/.test(id) ? Number(id) : id,
      ])
    ),
  };
}

function routeTo(component: () => ReactNode, path: string) {
  const root = createRootRoute();
  const chat = createRoute({ getParentRoute: () => root, id: 'chat' });

  const page = createRoute({
    component,
    getParentRoute: () => chat,
    params: { parse: routeParams },
    path,
  });

  return root.addChildren([chat.addChildren([page])]);
}

export async function renderWithRouter(
  component: () => ReactNode,
  {
    client,
    path = '/',
    route,
  }: { client?: QueryClient; path?: string; route?: string } = {}
) {
  const router = createRouter({
    history: createMemoryHistory({ initialEntries: [path] }),
    routeTree:
      route === undefined
        ? createRootRoute({ component })
        : routeTo(component, route),
  });

  return {
    ...(await renderWithQuery(<RouterProvider router={router} />, client)),
    router,
  };
}

export function renderHookWithQuery<T>(hook: () => T, client = quickClient()) {
  return renderHook(hook, { wrapper: wrapper(client) });
}

export function drag(
  type: 'dragenter' | 'dragleave' | 'dragover' | 'drop',
  target: Element,
  ...names: string[]
) {
  const dataTransfer = new DataTransfer();

  for (const name of names) {
    dataTransfer.items.add(new File([name], name, { type: 'text/plain' }));
  }

  return target.dispatchEvent(
    new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer })
  );
}

type Point = [x: number, y: number, at: number];

export function swipe(
  target: Element,
  points: Point[],
  end: 'touchcancel' | 'touchend' = 'touchend'
) {
  const send = (type: string, [clientX, clientY, at]: Point) => {
    const touch = new Touch({ clientX, clientY, identifier: 1, target });

    const event = new TouchEvent(type, {
      bubbles: true,
      cancelable: true,
      changedTouches: [touch],
      touches: type === end ? [] : [touch],
    });

    Object.defineProperty(event, 'timeStamp', { value: at });

    target.dispatchEvent(event);
  };

  for (const [index, point] of points.entries()) {
    send(index === 0 ? 'touchstart' : 'touchmove', point);
  }

  const [x, y] = points.at(-1)!;

  return { finish: (at: number) => send(end, [x, y, at]) };
}

type Listener = (event: { data: string }) => void;

export class FakeEventSource {
  static readonly CLOSED = 2;
  static current: FakeEventSource | undefined;

  closed = false;
  listeners = new Map<string, Listener>();
  readyState = 1;
  url: string | URL;

  constructor(url: string | URL) {
    this.url = url;
    FakeEventSource.current = this;
  }

  addEventListener(type: string, listener: Listener) {
    this.listeners.set(type, listener);
  }

  close() {
    this.closed = true;
  }

  refuse() {
    this.readyState = FakeEventSource.CLOSED;
    this.emit('error', '');
  }

  emit(type: string, data: unknown) {
    this.listeners.get(type)?.({
      data: typeof data === 'string' ? data : JSON.stringify(data),
    });
  }
}
