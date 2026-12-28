import { useTip } from '@/lib/data/capabilities';
import { fade } from '@/lib/feel/motion';
import { useMediaQuery } from '@/lib/media';
import { AnimatePresence, m } from 'motion/react';
import { useEffect, useState } from 'react';

const IDLE_MS = 5000;

const activity = ['keydown', 'pointerdown', 'wheel'] as const;

function useIdle(active: boolean) {
  const [idle, setIdle] = useState(false);

  useEffect(() => {
    if (!active) {
      return undefined;
    }

    let timer = setTimeout(() => setIdle(true), IDLE_MS);

    const restart = () => {
      clearTimeout(timer);
      timer = setTimeout(() => setIdle(true), IDLE_MS);
    };

    for (const event of activity) {
      window.addEventListener(event, restart, { passive: true });
    }

    return () => {
      clearTimeout(timer);

      for (const event of activity) {
        window.removeEventListener(event, restart);
      }

      setIdle(false);
    };
  }, [active]);

  return active && idle;
}

export function useComposerTip(watching: boolean, quiet: boolean) {
  const idle = useIdle(watching && quiet);

  return useTip(watching, idle);
}

export function Placeholder({ text }: { text: string }) {
  const reduced = useMediaQuery('(prefers-reduced-motion: reduce)');

  const transition = reduced ? { duration: 0 } : fade.base;

  return (
    <span
      aria-hidden='true'
      className='pointer-events-none absolute inset-x-0 top-0 grid px-5 pt-4 leading-snug text-muted-foreground select-none'
    >
      <AnimatePresence initial={false}>
        <m.span
          key={text}
          animate={{ opacity: 1, transition }}
          className='col-start-1 row-start-1 truncate'
          exit={{ opacity: 0, transition }}
          initial={{ opacity: 0 }}
        >
          {text}
        </m.span>
      </AnimatePresence>
    </span>
  );
}
