import { useDark } from '@/lib/feel/dark';
import { useMediaQuery } from '@/lib/media';
import { cn } from '@/lib/utils';
import { CatchBoundary } from '@tanstack/react-router';
import { useEffect, useRef, useState } from 'react';

import type { Cue, Performer, Scene, Stage } from './scene';

const FRAME_MS = 30;

const LONGEST_STEP = 0.1;

const SETTLE_STEPS = 150;

type Show = {
  cue: (cue: Cue) => void;
  repaint: () => void;
  stop: () => void;
};

type Production = {
  canvas: HTMLCanvasElement;
  onFail: (error: unknown) => void;
  performer: Performer;
};

function build({ canvas, performer }: Production) {
  const box = canvas.parentElement?.querySelector('[data-slot=composer-box]');
  const context = canvas.getContext('2d');
  const inks = new Map<string, string>();
  const style = getComputedStyle(canvas);

  const ink = (token: string) => {
    const known = inks.get(token);

    if (known !== undefined) {
      return known;
    }

    const value = style.getPropertyValue(`--${token}`).trim();

    inks.set(token, value);

    return value;
  };

  const measure = (): Stage => {
    const area = canvas.getBoundingClientRect();
    const shell = box?.getBoundingClientRect();

    return {
      box: shell && {
        height: shell.height,
        left: shell.left - area.left,
        top: shell.top - area.top,
        width: shell.width,
      },
      height: area.height,
      ink,
      width: area.width,
    };
  };

  const draw = (stage: Stage) => {
    if (!context) {
      return;
    }

    const ratio = window.devicePixelRatio;
    const height = Math.round(stage.height * ratio);
    const width = Math.round(stage.width * ratio);

    if (canvas.height !== height || canvas.width !== width) {
      canvas.height = height;
      canvas.width = width;
    }

    context.save();
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    context.clearRect(0, 0, stage.width, stage.height);
    context.imageSmoothingEnabled = false;
    performer.draw(context, stage);
    context.restore();
  };

  return { box, draw, forget: () => inks.clear(), measure };
}

function play(production: Production): Show {
  const { onFail, performer } = production;
  const { draw, forget, measure } = build(production);
  const cues: Cue[] = [];

  let frame = 0;
  let last: number | undefined;

  const perform = (seconds: number) => {
    const stage = measure();

    for (const cue of cues.splice(0)) {
      performer.cue(cue, stage);
    }

    performer.step(seconds, stage);
    draw(stage);
  };

  const tick = (now: number) => {
    const elapsed = last === undefined ? FRAME_MS : now - last;

    if (elapsed >= FRAME_MS) {
      last = now;

      try {
        perform(Math.min(elapsed / 1_000, LONGEST_STEP));
      } catch (error) {
        onFail(error);
        return;
      }
    }

    frame = requestAnimationFrame(tick);
  };

  const resume = () => {
    cancelAnimationFrame(frame);

    last = undefined;

    if (!document.hidden) {
      frame = requestAnimationFrame(tick);
    }
  };

  document.addEventListener('visibilitychange', resume);

  resume();

  return {
    cue: (cue) => {
      cues.push(cue);
    },
    repaint: forget,
    stop: () => {
      cancelAnimationFrame(frame);
      document.removeEventListener('visibilitychange', resume);
    },
  };
}

function pose(production: Production): Show {
  const { canvas, onFail, performer } = production;
  const { box, draw, forget, measure } = build(production);

  const attempt = (act: (stage: Stage) => void) => {
    try {
      act(measure());
    } catch (error) {
      onFail(error);
    }
  };

  attempt((stage) => {
    for (let step = 0; step < SETTLE_STEPS; step += 1) {
      performer.step(LONGEST_STEP, stage);
    }
  });

  const observer = new ResizeObserver(() =>
    attempt((stage) => {
      performer.step(0, stage);
      draw(stage);
    })
  );

  observer.observe(canvas);

  if (box) {
    observer.observe(box);
  }

  return {
    cue: () => undefined,
    repaint: () => {
      forget();
      attempt(draw);
    },
    stop: () => observer.disconnect(),
  };
}

type Props = {
  day: Date;
  draft: string;
  scene: Scene;
  sending: boolean;
};

function SceneCanvas({ day, draft, scene, sending }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const show = useRef<Show>(undefined);
  const [failure, setFailure] = useState<{ error: unknown }>();
  const [performer, setPerformer] = useState<Performer>();
  const dark = useDark();
  const reduced = useMediaQuery('(prefers-reduced-motion: reduce)');
  const before = useRef({ dark, draft, sending });

  if (failure) {
    throw failure.error;
  }

  useEffect(() => {
    const load = async () => {
      try {
        const cast = await scene.load();

        setPerformer(cast(day));
      } catch (error) {
        setFailure({ error });
      }
    };

    void load();
  }, [day, scene]);

  useEffect(() => {
    if (!canvas.current || !performer) {
      return undefined;
    }

    const stage = reduced ? pose : play;

    const current = stage({
      canvas: canvas.current,
      onFail: (error) => setFailure({ error }),
      performer,
    });

    show.current = current;

    return () => {
      current.stop();
      show.current = undefined;
    };
  }, [performer, reduced]);

  useEffect(() => {
    const was = before.current;

    before.current = { dark, draft, sending };

    if (dark !== was.dark) {
      show.current?.repaint();
    }

    if (draft !== was.draft && draft !== '') {
      show.current?.cue('type');
    }

    if (sending && !was.sending) {
      show.current?.cue('send');
    }
  }, [dark, draft, sending]);

  return (
    <canvas
      ref={canvas}
      aria-hidden
      className={cn(
        'pointer-events-none absolute inset-0 size-full',
        performer && 'duration-story motion-safe:animate-in motion-safe:fade-in'
      )}
      data-slot='scene'
    />
  );
}

function Struck() {
  return null;
}

export function SceneLayer(props: Props) {
  const production = `${props.scene.label}:${props.day.getTime()}`;

  return (
    <CatchBoundary errorComponent={Struck} getResetKey={() => production}>
      <SceneCanvas key={production} {...props} />
    </CatchBoundary>
  );
}
