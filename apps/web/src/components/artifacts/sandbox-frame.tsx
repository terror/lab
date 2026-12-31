import { useDark } from '@/lib/feel/dark';
import { spring } from '@/lib/feel/motion';
import type { TweakValues } from '@lab/app-kit/tweaks';
import type { AppTestStep } from '@lab/protocol/app-test';
import { m } from 'motion/react';
import { useEffect, useRef, useState } from 'react';

import { keepHeight, keptHeight } from './frame-height';
import {
  type FrameHandlers,
  type FramePort,
  type View,
  connectFrame,
  renderMessage,
} from './frame-port';
import { frameTheme } from './frame-theme';

export const MIN_HEIGHT = 48;

const MAX_HEIGHT = 10_000;

const SETTLED_MS = 300;

type Phase = 'arrived' | 'closed' | 'drawn' | 'sized' | 'waiting';

type Handlers = FrameHandlers & {
  height?: (height: number) => void;
  watch?: (onSaved: (key?: string) => void) => () => void;
};

const unheard: Handlers = {};

const FRAME_SANDBOX = 'allow-scripts allow-forms';

export function SandboxFrame({
  arriving = false,
  fill = false,
  from,
  glide = true,
  height: fixed,
  html,
  kit,
  on = unheard,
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
  on?: Handlers;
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
  const port = useRef<FramePort>(undefined);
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
  const props = { on, picking, test };
  const live = useRef(props);
  const reported = useRef(false);

  const [kept] = useState(() => keptHeight(place));
  const [height, setHeight] = useState(from ?? kept ?? MIN_HEIGHT);
  const [phase, setPhase] = useState<Phase>('waiting');
  const [gliding, setGliding] = useState(
    from !== undefined || (place !== undefined && kept === undefined)
  );
  const [watching, setWatching] = useState(false);

  const { height: onHeight, watch: onWatch } = on;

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
    port.current?.tell(renderMessage(latest.current));
  }, [fill, html, kit, past, scripts]);

  useEffect(() => {
    port.current?.tell({ on: picking, type: 'picking' });
  }, [picking]);

  useEffect(() => {
    latest.current = { ...latest.current, title };
    port.current?.tell({ title, type: 'title' });
  }, [title]);

  useEffect(() => {
    latest.current = { ...latest.current, dark, tweaks };
    port.current?.tell({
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
        ? onWatch?.((key) => port.current?.tell({ key, type: 'saved' }))
        : undefined,
    [onWatch, watching]
  );

  useEffect(() => () => port.current?.close(), []);

  const connect = () => {
    const element = frame.current;
    const target = element?.contentWindow;

    if (port.current) {
      port.current.close();

      if (target === joined.current) {
        setPhase('closed');
        return;
      }

      setPhase('waiting');
    }

    if (!element || !target) {
      return;
    }

    joined.current = target;
    port.current = connectFrame(element, target, {
      current: () => ({ ...live.current, view: latest.current }),
      onShown: () => advance(['waiting'], 'drawn'),
      onSize: (next) => {
        advance(['drawn', 'waiting'], 'sized');
        setHeight(Math.min(Math.max(next, MIN_HEIGHT), MAX_HEIGHT));
      },
      onWatch: () => setWatching(true),
    });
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
