import { useDark } from '@/lib/feel/dark';
import { spring } from '@/lib/feel/motion';
import { pageZoom } from '@/lib/zoom';
import type { TweakValues } from '@lab/app-kit/tweaks';
import type { AppTestStep } from '@lab/protocol/app-test';
import { assertNever } from '@lab/protocol/assert';
import {
  APP_ERROR_LENGTH,
  APP_MESSAGE_LENGTH,
  APP_PART_LENGTH,
} from '@lab/protocol/lengths';
import { m } from 'motion/react';
import { useEffect, useRef, useState } from 'react';
import { z } from 'zod';

import { keepHeight, keptHeight } from './frame-height';
import { type FrameView, frameTheme, framed } from './frame-theme';

export const MIN_HEIGHT = 48;

const MAX_HEIGHT = 10_000;

const SETTLED_MS = 300;

const partText = z.string().max(APP_PART_LENGTH);

const partSchema = z.object({
  html: partText,
  label: partText,
  path: partText,
});

export type AppPart = z.infer<typeof partSchema>;

const messageSchema = z.discriminatedUnion('type', [
  partSchema.extend({ type: z.literal('picked') }),
  z.object({
    free: z.boolean(),
    left: z.number(),
    phase: z.enum(['cancel', 'drop', 'move', 'start']),
    top: z.number(),
    touch: z.boolean(),
    type: z.literal('grab'),
    x: z.number(),
    y: z.number(),
  }),
  z.object({ type: z.literal('ready') }),
  z.object({ run: z.number(), type: z.literal('held') }),
  z.object({ type: z.literal('shown') }),
  z.object({ height: z.number(), type: z.literal('size') }),
  z.object({
    message: z.string().max(APP_ERROR_LENGTH),
    run: z.number(),
    type: z.literal('error'),
  }),
  z.object({
    text: z.string().max(APP_MESSAGE_LENGTH),
    type: z.literal('send'),
  }),
  z.object({
    active: z.boolean(),
    args: z.unknown(),
    id: z.number(),
    method: z.string().max(100),
    type: z.literal('call'),
  }),
  z.object({
    type: z.literal('open'),
    url: z.string().max(APP_MESSAGE_LENGTH),
  }),
  z.object({
    blank: z.boolean(),
    run: z.number(),
    type: z.literal('settled'),
  }),
  z.object({
    problem: z.string().max(APP_ERROR_LENGTH),
    type: z.literal('tested'),
  }),
  z.object({ type: z.literal('watch') }),
]);

type GrabMessage = Extract<z.infer<typeof messageSchema>, { type: 'grab' }>;

type ToFrame =
  | ReturnType<typeof renderMessage>
  | (Awaited<ReturnType<typeof answer>> & { id: number; type: 'reply' })
  | { dark: boolean; theme: string; type: 'theme' }
  | { key?: string; type: 'saved' }
  | { on: boolean; type: 'picking' }
  | { steps: readonly AppTestStep[]; type: 'test' }
  | { title: string; type: 'title' }
  | { type: 'grabbable' };

function tell(port: MessagePort | undefined, message: ToFrame) {
  port?.postMessage(message);
}

export type Grab = Pick<GrabMessage, 'free' | 'phase' | 'touch'> & {
  at: { x: number; y: number };
};

type Phase = 'arrived' | 'closed' | 'drawn' | 'sized' | 'waiting';

const FRAME_SANDBOX = 'allow-scripts allow-forms';

export type FrameCall = (
  method: string,
  args: unknown,
  active: boolean
) => Promise<unknown>;

async function answer(
  { active, args, method }: { active: boolean; args: unknown; method: string },
  onCall?: FrameCall
) {
  try {
    if (!onCall) {
      throw new Error(`lab.${method} isn’t available here.`);
    }

    return { value: await onCall(method, args, active) };
  } catch (error) {
    return { error: error instanceof Error ? error.message : String(error) };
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

type View = FrameView & {
  html: string;
  past: boolean;
  run: number;
  scripts: boolean;
  title: string;
};

function renderMessage({ html, past, run, scripts, title, ...view }: View) {
  return {
    dark: view.dark,
    html: framed(html, view),
    keep: !past,
    run,
    scripts,
    title,
    type: 'render' as const,
  };
}

export function SandboxFrame({
  arriving = false,
  fill = false,
  from,
  glide = true,
  height: fixed,
  html,
  kit,
  onCall,
  onError,
  onGrab,
  onHeight,
  onHeld,
  onPicked,
  onSend,
  onSettled,
  onTested,
  onWatch,
  past = false,
  picking = false,
  place,
  preview = false,
  scripts = true,
  test,
  title,
  tweaks,
}: {
  arriving?: boolean;
  fill?: boolean;
  from?: number;
  glide?: boolean;
  height?: number;
  html: string;
  kit?: number;
  onCall?: FrameCall;
  onError?: (message: string) => void;
  onGrab?: (grab: Grab) => void;
  onHeight?: (height: number) => void;
  onHeld?: () => void;
  onPicked?: (part: AppPart) => void;
  onSend?: (text: string) => void;
  onSettled?: (blank: boolean) => void;
  onTested?: (problem: string) => void;
  onWatch?: (onSaved: (key?: string) => void) => () => void;
  past?: boolean;
  picking?: boolean;
  place?: string;
  preview?: boolean;
  scripts?: boolean;
  test?: readonly AppTestStep[];
  title: string;
  tweaks?: TweakValues;
}) {
  const dark = useDark();

  const frame = useRef<HTMLIFrameElement>(null);
  const joined = useRef<Window>(undefined);
  const port = useRef<MessagePort>(undefined);
  const latest = useRef<View>({
    dark,
    fill,
    html,
    kit,
    past,
    run: 0,
    scripts,
    title,
    tweaks,
  });
  const props = {
    onCall,
    onError,
    onGrab,
    onHeld,
    onPicked,
    onSend,
    onSettled,
    onTested,
    picking,
    test,
  };
  const live = useRef(props);
  const grabbed = useRef({ left: 0, top: 0, x: 0, y: 0 });
  const reported = useRef(false);

  const [kept] = useState(() => keptHeight(place));
  const [height, setHeight] = useState(from ?? kept ?? MIN_HEIGHT);
  const [phase, setPhase] = useState<Phase>('waiting');
  const [gliding, setGliding] = useState(
    from !== undefined || (place !== undefined && kept === undefined)
  );
  const [watching, setWatching] = useState(false);

  const sized = phase === 'arrived' || phase === 'sized';

  const advance = (before: readonly Phase[], next: Phase) =>
    setPhase((current) => (before.includes(current) ? next : current));

  useEffect(() => {
    live.current = props;
  });

  useEffect(() => {
    latest.current = {
      ...latest.current,
      fill,
      html,
      kit,
      past,
      run: latest.current.run + 1,
      scripts,
    };
    tell(port.current, renderMessage(latest.current));
  }, [fill, html, kit, past, scripts]);

  useEffect(() => {
    tell(port.current, { on: picking, type: 'picking' });
  }, [picking]);

  useEffect(() => {
    latest.current = { ...latest.current, title };
    tell(port.current, { title, type: 'title' });
  }, [title]);

  useEffect(() => {
    latest.current = { ...latest.current, dark, tweaks };
    tell(port.current, {
      dark,
      theme: frameTheme(latest.current.html, { dark, tweaks }),
      type: 'theme',
    });
  }, [dark, tweaks]);

  useEffect(() => {
    if (!sized || place === undefined) {
      return undefined;
    }

    if (reported.current) {
      onHeight?.(height);
    }

    const timer = setTimeout(() => {
      reported.current = true;
      keepHeight(place, height);
      onHeight?.(height);
    }, SETTLED_MS);

    return () => clearTimeout(timer);
  }, [height, onHeight, place, sized]);

  useEffect(
    () =>
      watching
        ? onWatch?.((key) => tell(port.current, { key, type: 'saved' }))
        : undefined,
    [onWatch, watching]
  );

  useEffect(() => () => port.current?.close(), []);

  const relayGrab = ({
    free,
    left,
    phase: step,
    top,
    touch,
    x,
    y,
  }: GrabMessage) => {
    if (step === 'start') {
      const box = frame.current?.getBoundingClientRect();

      grabbed.current = {
        left: left + (box?.left ?? 0),
        top: top + (box?.top ?? 0),
        x,
        y,
      };
    }

    const start = grabbed.current;
    const zoom = pageZoom(window);

    live.current.onGrab?.({
      at: {
        x: start.left + (x - start.x) / zoom,
        y: start.top + (y - start.y) / zoom,
      },
      free,
      phase: step,
      touch,
    });
  };

  const connect = () => {
    const target = frame.current?.contentWindow;

    if (port.current) {
      port.current.close();

      if (target === joined.current) {
        setPhase('closed');
        return;
      }

      setPhase('waiting');
    }

    if (!target) {
      return;
    }

    const channel = new MessageChannel();

    channel.port1.addEventListener('message', ({ data }) => {
      const message = messageSchema.safeParse(data).data;

      if (
        !message ||
        ('run' in message && message.run !== latest.current.run)
      ) {
        return;
      }

      switch (message.type) {
        case 'call':
          void answer(message, live.current.onCall).then((reply) =>
            tell(channel.port1, {
              ...reply,
              id: message.id,
              type: 'reply',
            })
          );
          break;
        case 'error':
          live.current.onError?.(message.message);
          break;
        case 'grab':
          relayGrab(message);
          break;
        case 'held':
          live.current.onHeld?.();
          break;
        case 'open':
          if (navigator.userActivation.isActive) {
            openLink(message.url, latest.current.html);
          }

          break;
        case 'picked':
          live.current.onPicked?.(message);
          break;
        case 'ready':
          tell(channel.port1, renderMessage(latest.current));
          break;
        case 'send':
          if (navigator.userActivation.isActive) {
            live.current.onSend?.(message.text);
          }

          break;
        case 'settled':
          live.current.onSettled?.(message.blank);

          if (live.current.test) {
            tell(channel.port1, {
              steps: live.current.test,
              type: 'test',
            });
          }

          break;
        case 'shown':
          advance(['waiting'], 'drawn');

          if (live.current.onGrab) {
            tell(channel.port1, { type: 'grabbable' });
          }

          if (live.current.picking) {
            tell(channel.port1, { on: true, type: 'picking' });
          }

          break;
        case 'size':
          advance(['drawn', 'waiting'], 'sized');
          setHeight(Math.min(Math.max(message.height, MIN_HEIGHT), MAX_HEIGHT));
          break;
        case 'tested':
          live.current.onTested?.(message.problem);
          break;
        case 'watch':
          setWatching(true);
          break;
        default:
          assertNever(message);
      }
    });

    channel.port1.start();

    joined.current = target;
    port.current = channel.port1;

    target.postMessage({ type: 'lab:connect' }, '*', [channel.port2]);
  };

  if (phase === 'closed') {
    return (
      <p className='text-sm text-muted-foreground'>
        This preview tried to leave its frame and was closed.
      </p>
    );
  }

  const shown = fill ? '100%' : (fixed ?? height);

  return (
    <m.iframe
      allow=''
      animate={gliding ? { height: shown } : undefined}
      className='block w-full border-0 bg-transparent'
      data-arriving={(arriving && phase === 'sized') || undefined}
      data-preview={preview || (arriving && !sized) || undefined}
      data-slot='sandbox-frame'
      data-waiting={phase === 'waiting' || undefined}
      initial={false}
      onAnimationComplete={() => sized && setGliding(false)}
      onAnimationEnd={() => advance(['sized'], 'arrived')}
      onLoad={connect}
      ref={frame}
      referrerPolicy='no-referrer'
      sandbox={FRAME_SANDBOX}
      src='/frame'
      style={{
        colorScheme: dark ? 'dark' : 'light',
        height: gliding ? undefined : shown,
      }}
      title={title}
      transition={glide ? spring.glide : { duration: 0 }}
    />
  );
}
