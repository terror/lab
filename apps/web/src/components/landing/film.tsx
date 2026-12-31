import { IconButton } from '@/components/ui/icon-button';
import { useDark } from '@/lib/feel/dark';
import { useMoment } from '@/lib/feel/moment';
import { useInView, watchView } from '@/lib/in-view';
import { cn } from '@/lib/utils';
import { Pause, Play, RotateCcw } from 'lucide-react';
import {
  type ComponentType,
  useEffect,
  useLayoutEffect,
  useState,
} from 'react';

import { share } from './film-time';
import { CELL, type Grid } from './pixels';

const FADE = 0.3;

const LONGEST_STEP = 0.05;

type Place = { height: number; width: number; x: number; y: number };

export type Stage = Grid & {
  height: number;
  places: ReadonlyMap<string, Place>;
  width: number;
};

export type Answer = 'approved' | 'denied';

export type Shot = {
  answer: Answer | undefined;
  at: number;
  dark: boolean;
  onAnswer: (answer: Answer) => void;
  stage: Stage;
};

export type FilmReel = {
  hold?: number;
  Scene: ComponentType<Shot>;
  seconds: number;
};

const nowhere: Place = { height: 0, width: 0, x: 0, y: 0 };

const unmeasured: Stage = {
  columns: 0,
  height: 0,
  places: new Map(),
  rows: 0,
  width: 0,
};

export function placeOf({ places }: Stage, name: string) {
  return places.get(name) ?? nowhere;
}

function place(element: HTMLElement, stage: HTMLElement): Place {
  let x = 0;
  let y = 0;
  let step: Element | null = element;

  while (step instanceof HTMLElement && step !== stage) {
    x += step.offsetLeft;
    y += step.offsetTop;
    step = step.offsetParent;
  }

  return { height: element.offsetHeight, width: element.offsetWidth, x, y };
}

function measure(stage: HTMLElement): Stage {
  const { clientHeight: height, clientWidth: width } = stage;

  return {
    columns: Math.ceil(width / CELL),
    height,
    places: new Map(
      [...stage.querySelectorAll<HTMLElement>('[data-place]')].map(
        (element) => [element.dataset.place ?? '', place(element, stage)]
      )
    ),
    rows: Math.ceil(height / CELL),
    width,
  };
}

function useStage(element: HTMLElement | null) {
  const [stage, setStage] = useState(unmeasured);

  useLayoutEffect(() => {
    if (!element) {
      return undefined;
    }

    const update = () => setStage(measure(element));

    const observer = new ResizeObserver(update);

    observer.observe(element);
    update();

    return () => observer.disconnect();
  }, [element]);

  return stage;
}

export function Film({
  className,
  film: { hold, Scene, seconds },
  following = false,
  onProgress,
}: {
  className?: string;
  film: FilmReel;
  following?: boolean;
  onProgress?: (progress: number) => void;
}) {
  const autoplay = useMoment('landing.film').on;
  const dark = useDark();
  const [element, setElement] = useState<HTMLDivElement | null>(null);
  const stage = useStage(element);
  const visible = useInView(element, false);
  const [answer, setAnswer] = useState<Answer>();
  const [playing, setPlaying] = useState(false);
  const [met, setMet] = useState(false);

  const end = hold === undefined || answer ? seconds : hold;

  const [at, setAt] = useState(following && autoplay ? 0 : end);

  const ended = at >= end;

  const running = playing && visible && !ended;

  const restart = () => {
    setAnswer(undefined);
    setAt(0);
    setPlaying(true);
  };

  useEffect(() => {
    if (!autoplay || !element || met) {
      return undefined;
    }

    return watchView(
      element,
      (reached) => {
        if (reached) {
          setMet(true);
          setAt(0);
          setPlaying(true);
        }
      },
      { rootMargin: '-50% 0px' }
    );
  }, [autoplay, element, met]);

  useEffect(() => {
    if (!running) {
      return undefined;
    }

    let last: number | undefined;

    const tick = (now: number) => {
      const elapsed = Math.min(LONGEST_STEP, (now - (last ?? now)) / 1_000);

      last = now;
      frame = requestAnimationFrame(tick);

      setAt((current) => Math.min(end, current + elapsed));
    };

    let frame = requestAnimationFrame(tick);

    return () => cancelAnimationFrame(frame);
  }, [end, running]);

  useEffect(() => {
    if (playing) {
      onProgress?.(at / seconds);
    }
  }, [at, onProgress, playing, seconds]);

  const control = () => {
    if (running) {
      return { icon: Pause, label: 'Pause', onClick: () => setPlaying(false) };
    }

    return ended
      ? { icon: RotateCcw, label: 'Play again', onClick: restart }
      : { icon: Play, label: 'Play', onClick: () => setPlaying(true) };
  };

  const { icon: Icon, label, onClick } = control();

  return (
    <div
      ref={setElement}
      className={cn(
        'relative overflow-hidden rounded-card bg-muted',
        !running && !ended && '**:paused',
        className
      )}
    >
      <div
        className='absolute inset-0 flex items-center justify-center px-4'
        inert={hold === undefined}
        style={{ opacity: share(at, 0, FADE) }}
      >
        <Scene
          answer={answer}
          at={at}
          dark={dark}
          onAnswer={(given) => {
            setAnswer(given);
            setAt(autoplay ? end : seconds);
            setPlaying(true);
          }}
          stage={stage}
        />
      </div>
      <IconButton
        className='absolute right-3 bottom-3 rounded-full bg-card dark:bg-card'
        label={label}
        onClick={onClick}
        variant='outline'
      >
        <Icon />
      </IconButton>
    </div>
  );
}
