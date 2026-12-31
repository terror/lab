import { pageZoom } from '@/lib/zoom';
import {
  type AppPart,
  type FromFrame,
  type ToFrame,
  readFromFrame,
} from '@lab/app-kit/messages';
import type { AppTestStep } from '@lab/protocol/app-test';
import { assertNever } from '@lab/protocol/assert';

import { type FrameView, framed } from './frame-theme';

type GrabMessage = Extract<FromFrame, { type: 'grab' }>;

export type Grab = Pick<GrabMessage, 'free' | 'phase' | 'touch'> & {
  at: { x: number; y: number };
};

type FrameCall = (
  method: string,
  args: unknown,
  active: boolean
) => Promise<unknown>;

export type FrameHandlers = {
  call?: FrameCall;
  error?: (message: string) => void;
  grab?: (grab: Grab) => void;
  held?: () => void;
  picked?: (part: AppPart) => void;
  send?: (text: string) => void;
  settled?: (blank: boolean) => void;
  tested?: (problem: string) => void;
};

export type View = FrameView & {
  html: string;
  past: boolean;
  run: number;
  scripts: boolean;
  title: string;
};

type Current = {
  on: FrameHandlers;
  picking: boolean;
  test?: readonly AppTestStep[];
  view: View;
};

export type FramePort = ReturnType<typeof connectFrame>;

export function renderMessage({
  html,
  past,
  run,
  scripts,
  title,
  ...view
}: View): ToFrame {
  return {
    dark: view.dark,
    html: framed(html, view),
    keep: !past,
    run,
    scripts,
    title,
    type: 'render',
  };
}

async function answer(
  { active, args, id, method }: Extract<FromFrame, { type: 'call' }>,
  call?: FrameCall
): Promise<ToFrame> {
  try {
    if (!call) {
      throw new Error(`lab.${method} isn’t available here.`);
    }

    return { id, type: 'reply', value: await call(method, args, active) };
  } catch (error) {
    return {
      error: error instanceof Error ? error.message : String(error),
      id,
      type: 'reply',
    };
  }
}

function openLink(url: string, html: string) {
  const written = html.replaceAll('&amp;', '&');

  const linked = ['"', "'"].some((quote) =>
    written.includes(`href=${quote}${url}${quote}`)
  );

  if (linked && url.startsWith('https://')) {
    window.open(url, '_blank', 'noopener,noreferrer');
  }
}

function followGrab(frame: HTMLIFrameElement) {
  let start = { left: 0, top: 0, x: 0, y: 0 };

  return ({ free, left, phase, top, touch, x, y }: GrabMessage): Grab => {
    if (phase === 'start') {
      const box = frame.getBoundingClientRect();

      start = { left: left + box.left, top: top + box.top, x, y };
    }

    const zoom = pageZoom(window);

    return {
      at: {
        x: start.left + (x - start.x) / zoom,
        y: start.top + (y - start.y) / zoom,
      },
      free,
      phase,
      touch,
    };
  };
}

export function connectFrame(
  frame: HTMLIFrameElement,
  target: Window,
  {
    current,
    onShown,
    onSize,
    onWatch,
  }: {
    current: () => Current;
    onShown: () => void;
    onSize: (height: number) => void;
    onWatch: () => void;
  }
) {
  const { port1: port, port2 } = new MessageChannel();

  const tell = (message: ToFrame) => port.postMessage(message);

  const grabbed = followGrab(frame);

  const hear = (message: FromFrame) => {
    const { on, picking, test, view } = current();

    if ('run' in message && message.run !== view.run) {
      return;
    }

    switch (message.type) {
      case 'call':
        void answer(message, on.call).then(tell);
        break;
      case 'error':
        on.error?.(message.message);
        break;
      case 'grab':
        on.grab?.(grabbed(message));
        break;
      case 'held':
        on.held?.();
        break;
      case 'open':
        if (navigator.userActivation.isActive) {
          openLink(message.url, view.html);
        }

        break;
      case 'picked':
        on.picked?.(message);
        break;
      case 'ready':
        tell(renderMessage(view));
        break;
      case 'send':
        if (navigator.userActivation.isActive) {
          on.send?.(message.text);
        }

        break;
      case 'settled':
        on.settled?.(message.blank);

        if (test) {
          tell({ steps: test, type: 'test' });
        }

        break;
      case 'shown':
        onShown();

        if (on.grab) {
          tell({ type: 'grabbable' });
        }

        if (picking) {
          tell({ on: true, type: 'picking' });
        }

        break;
      case 'size':
        onSize(message.height);
        break;
      case 'tested':
        on.tested?.(message.problem);
        break;
      case 'watch':
        onWatch();
        break;
      default:
        assertNever(message);
    }
  };

  port.addEventListener('message', ({ data }) => {
    const message = readFromFrame(data);

    if (message) {
      hear(message);
    }
  });

  port.start();

  target.postMessage({ type: 'lab:connect' }, '*', [port2]);

  return { close: () => port.close(), tell };
}
