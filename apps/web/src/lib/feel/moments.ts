import type { LiveMark } from '@/components/ui/live-mark';
import type { ComponentProps } from 'react';

type Mark = NonNullable<ComponentProps<typeof LiveMark>['state']>;

type Limit =
  | { by?: string; max: number; per: 'day' | 'ever' | 'session' }
  | { by?: never; max: number; per: 'tick' };

type Budget = readonly [Limit, ...Limit[]];

export type Moment = {
  budget?: Budget;
  effect?: 'confetti';
  hidden?: 'wait';
  mark?: Mark;
  ms?: number;
  reduced: 'skip' | 'still';
};

export const moments = {
  'ask.ahem': {
    budget: [{ by: 'call', max: 1, per: 'session' }],
    mark: 'ahem',
    reduced: 'still',
  },
  'ask.drift': {
    mark: 'drift',
    ms: 640,
    reduced: 'still',
  },
  'ask.gulp': {
    mark: 'gulp',
    ms: 640,
    reduced: 'still',
  },
  'chat.caret': {
    reduced: 'still',
  },
  'drop.swallow': {
    mark: 'swallow',
    ms: 700,
    reduced: 'skip',
  },
  'empty.enter': {
    budget: [{ by: 'pose', max: 1, per: 'session' }],
    hidden: 'wait',
    reduced: 'still',
  },
  'home.arrive': {
    budget: [{ max: 1, per: 'session' }],
    hidden: 'wait',
    reduced: 'still',
  },
  'home.fizz': {
    budget: [{ max: 1, per: 'session' }],
    mark: 'fizz',
    ms: 2_250,
    reduced: 'skip',
  },
  'image.develop': {
    ms: 900,
    reduced: 'still',
  },
  'plan.complete': {
    budget: [
      { by: 'plan', max: 1, per: 'ever' },
      { max: 3, per: 'day' },
    ],
    effect: 'confetti',
    hidden: 'wait',
    ms: 1_000,
    reduced: 'skip',
  },
  'rail.done': {
    mark: 'done',
    ms: 700,
    reduced: 'skip',
  },
  'row.handoff': {
    budget: [{ max: 6, per: 'tick' }],
    mark: 'handoff',
    ms: 950,
    reduced: 'still',
  },
  'row.title': {
    ms: 800,
    reduced: 'still',
  },
  'run.done': {
    hidden: 'wait',
    mark: 'done',
    ms: 1_000,
    reduced: 'still',
  },
  'run.proud': {
    hidden: 'wait',
    mark: 'proud',
    ms: 1_000,
    reduced: 'still',
  },
  'run.slip': {
    mark: 'error',
    ms: 620,
    reduced: 'still',
  },
  'theme.pour': {
    ms: 500,
    reduced: 'skip',
  },
} as const satisfies Record<`${string}.${string}`, Moment>;

export type MomentId = keyof typeof moments;
