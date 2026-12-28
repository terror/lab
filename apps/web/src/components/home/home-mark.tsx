import { LiveMark } from '@/components/ui/live-mark';
import { onActivity } from '@/lib/activity';
import { useUnreadChats } from '@/lib/data/conversations';
import { useDraft } from '@/lib/data/drafts';
import { useMilestone } from '@/lib/data/milestones';
import { modelsQueryOptions } from '@/lib/data/models';
import { useMoment } from '@/lib/feel/moment';
import { spring, useMaxFeatures } from '@/lib/feel/motion';
import { outfitFor } from '@/lib/feel/outfits';
import { usePersistentState } from '@/lib/storage';
import { cn } from '@/lib/utils';
import type { Scene } from '@/scenes/scene';
import { useQuery } from '@tanstack/react-query';
import {
  LazyMotion,
  animate,
  m,
  useMotionValue,
  useSpring,
  useTransform,
  useVelocity,
} from 'motion/react';
import { useEffect, useRef, useState } from 'react';
import { z } from 'zod';

const DOZE_MS = 360_000;

const LEAN_MS = 1_600;

const TYPING_PACE = 3;

const SENDING_PACE = 6;

const LEASH = 52;

const SHAKES = 5;

const SHAKE_MS = 1_600;

function leash(offset: number) {
  return LEASH * Math.tanh(offset / LEASH);
}

function shaken(reversals: readonly number[]) {
  const now = performance.now();

  return reversals.filter((at) => now - at < SHAKE_MS).length >= SHAKES;
}

const poses = {
  leaning: { scaleX: 1.06, scaleY: 0.94, y: 1.875 },
  upright: { scaleX: 1, scaleY: 1, y: 0 },
};

function useLean(draft: string) {
  const [seen, setSeen] = useState(draft);
  const [changes, setChanges] = useState(0);

  if (seen !== draft) {
    setSeen(draft);
    setChanges(changes + 1);
  }

  useEffect(() => {
    if (changes === 0) {
      return undefined;
    }

    const timer = window.setTimeout(() => setChanges(0), LEAN_MS);

    return () => window.clearTimeout(timer);
  }, [changes]);

  return changes > 0;
}

const asleepSchema = z.boolean();

function useAsleep() {
  const models = useQuery(modelsQueryOptions);

  const [asleep, setAsleep] = usePersistentState(
    'home-asleep',
    asleepSchema,
    false
  );

  const without = models.data && models.data.models.length === 0;

  useEffect(() => {
    if (without !== undefined) {
      setAsleep(without);
    }
  }, [setAsleep, without]);

  return { asleep: without ?? asleep, before: asleep };
}

function useDoze(enabled: boolean) {
  const { asleep, before } = useAsleep();

  const [slept, setSlept] = useState(before);
  const [pose, setPose] = useState<'doze' | 'idle' | 'wake'>(
    before ? 'doze' : 'idle'
  );

  const dozing = pose === 'doze';

  if (slept !== asleep) {
    setSlept(asleep);
    setPose(asleep ? 'doze' : 'wake');
  }

  if (dozing && !enabled && !asleep) {
    setPose('wake');
  }

  useEffect(() => {
    if (!enabled || asleep) {
      return undefined;
    }

    if (dozing) {
      return onActivity(() => setPose('wake'));
    }

    let timer = window.setTimeout(() => setPose('doze'), DOZE_MS);

    const stop = onActivity(() => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => setPose('doze'), DOZE_MS);
    });

    return () => {
      window.clearTimeout(timer);
      stop();
    };
  }, [asleep, dozing, enabled]);

  return pose;
}

export function HomeMark({
  assemble,
  picked = false,
  scene,
  sending = false,
}: {
  assemble: boolean;
  picked?: boolean;
  scene?: Scene;
  sending?: boolean;
}) {
  const dressed = useMoment('home.dress').on;
  const idle = useMoment('home.idle').on;
  const playful = useMoment('home.toy').on;
  const fizz = useMoment('home.fizz');
  const unread = useUnreadChats();
  const [draft] = useDraft('new');
  const milestone = useMilestone();
  const [today] = useState(() => new Date());

  const waiting = unread.data?.waiting ?? [];

  const busy = (unread.data?.runs?.length ?? 0) + waiting.length > 0;

  const lively = idle && !busy;

  const typing = useLean(draft);

  const leaning = typing && lively;

  const typingPace = typing ? TYPING_PACE : 1;

  const pose = useDoze(lively);

  const states = {
    doze: 'doze',
    idle: assemble ? 'assemble' : 'idle',
    wake: 'wake',
  } as const;

  const { features } = useMaxFeatures();

  const x = useMotionValue(0);
  const y = useMotionValue(0);
  const leashX = useTransform(x, leash);
  const leashY = useTransform(y, leash);
  const tilt = useSpring(
    useTransform(useVelocity(x), [-300, 300], [-16, 16]),
    spring.snap
  );
  const shake = useRef({ direction: 0, reversals: [] as number[] });
  const [toy, setToy] = useState<'bubble' | 'fizz' | 'held'>();
  const [posed, setPosed] = useState(pose);

  if (posed !== pose) {
    setPosed(pose);
    setToy(undefined);
  }

  return (
    <LazyMotion features={features}>
      <m.span
        _dragX={x}
        _dragY={y}
        className={cn(
          'flex select-none',
          playful && 'cursor-grab touch-none active:cursor-grabbing'
        )}
        drag={playful}
        dragMomentum={false}
        onDrag={(_, { delta }) => {
          const direction = Math.abs(delta.x) > 0.8 ? Math.sign(delta.x) : 0;

          if (direction === 0 || direction === shake.current.direction) {
            return;
          }

          if (shake.current.direction !== 0) {
            shake.current.reversals.push(performance.now());
          }

          shake.current.direction = direction;
        }}
        onDragEnd={() => {
          void animate(x, 0, spring.pop);
          void animate(y, 0, spring.pop);
          setToy(
            shaken(shake.current.reversals) && fizz.play() ? 'fizz' : 'bubble'
          );
        }}
        onDragStart={() => {
          shake.current = { direction: 0, reversals: [] };
          setToy('held');
        }}
        style={{ originY: 0.9, rotate: tilt, x: leashX, y: leashY }}
      >
        <m.span
          animate={leaning ? poses.leaning : poses.upright}
          className='flex origin-bottom'
          transition={spring.lively}
        >
          <LiveMark
            className='size-10'
            outfit={
              dressed
                ? outfitFor({ day: today, milestone, picked, scene })
                : undefined
            }
            pace={sending ? SENDING_PACE : typingPace}
            state={toy ?? states[pose]}
          />
        </m.span>
      </m.span>
    </LazyMotion>
  );
}
