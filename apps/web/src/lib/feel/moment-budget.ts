import { readStored, writeStored } from '@/lib/storage';
import { z } from 'zod';

import { type Moment, type MomentId, moments } from './moments';

export type Subject = number | string;

const SUBJECTS = 50;

const ledgerSchema = z.record(z.string(), z.array(z.number()));

type Ledger = z.infer<typeof ledgerSchema>;

const homes = { day: 'device', ever: 'device', session: 'tab' } as const;

const ticks = new Map<MomentId, number>();

function since(per: keyof typeof homes, now: number) {
  return per === 'ever' ? 0 : new Date(now).setHours(0, 0, 0, 0);
}

function bounded(ledger: Ledger) {
  const subjects = new Map<string, number>();
  const kept: Ledger = {};

  const newest = Object.entries(ledger).toSorted(
    ([, first], [, second]) => (second.at(-1) ?? 0) - (first.at(-1) ?? 0)
  );

  for (const [key, stamps] of newest) {
    const slash = key.indexOf('/');
    const id = slash === -1 ? key : key.slice(0, slash);
    const count = subjects.get(id) ?? 0;

    if (Object.hasOwn(moments, id) && (slash === -1 || count < SUBJECTS)) {
      subjects.set(id, slash === -1 ? count : count + 1);
      kept[key] = stamps;
    }
  }

  return kept;
}

export function spend(id: MomentId, subject: Subject | undefined) {
  const entry: Moment = moments[id];
  const budget = [...(entry.budget ?? [])];
  const now = Date.now();
  const order = ticks.get(id) ?? 0;

  const ledgers = {
    device: readStored('moments', ledgerSchema, {}),
    tab: readStored('moments', ledgerSchema, {}, 'tab'),
  };

  const burst = budget.find(({ per }) => per === 'tick');

  const counted = budget.flatMap(({ by, max, per }) => {
    if (per === 'tick') {
      return [];
    }

    const key = by === undefined ? id : `${id}/${subject}`;

    return [{ from: since(per, now), home: homes[per], key, max }];
  });

  const full =
    (burst !== undefined && order >= burst.max) ||
    counted.some(
      ({ from, home, key, max }) =>
        (ledgers[home][key] ?? []).filter((at) => at >= from).length >= max
    );

  if (full) {
    return undefined;
  }

  const kept = {
    device: new Map<string, { from: number; max: number }>(),
    tab: new Map<string, { from: number; max: number }>(),
  };

  for (const { from, home, key, max } of counted) {
    const wider = kept[home].get(key) ?? { from, max };

    kept[home].set(key, {
      from: Math.min(from, wider.from),
      max: Math.max(max, wider.max),
    });
  }

  const written = [...new Set(counted.map((limit) => limit.home))].map(
    (home) => {
      const ledger = ledgers[home];

      for (const [key, { from, max }] of kept[home]) {
        ledger[key] = [
          ...(ledger[key] ?? []).filter((at) => at >= from),
          now,
        ].slice(-max);
      }

      return { home, ledger: bounded(ledger) };
    }
  );

  try {
    for (const { home, ledger } of written) {
      writeStored('moments', ledger, home);
    }
  } catch {
    return undefined;
  }

  if (burst) {
    if (order === 0) {
      queueMicrotask(() => ticks.delete(id));
    }

    ticks.set(id, order + 1);
  }

  return order;
}
