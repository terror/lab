import type { PourPhase } from '@/components/ui/pour-flask';
import { useMoment } from '@/lib/feel/moment';
import { useEffect, useState } from 'react';

import type { Item } from './items';

const steps = {
  brew: { ms: 1_400, next: 'pour' },
  gulp: { ms: 460, next: 'brew' },
  pour: { ms: 1_200, next: 'idle' },
} as const satisfies Record<
  Exclude<PourPhase, 'idle'>,
  { ms: number; next: PourPhase }
>;

export function usePour() {
  const pours = useMoment('landing.pour').on;
  const [made, setMade] = useState<Item>('chores');
  const [step, setStep] = useState<PourPhase>('idle');
  const [wanted, setWanted] = useState<Item>('chores');

  const phase = pours ? step : 'idle';
  const working = phase === 'gulp' || phase === 'brew';

  useEffect(() => {
    if (phase === 'idle') {
      return undefined;
    }

    const { ms, next } = steps[phase];

    const timer = window.setTimeout(() => {
      setStep(next);

      if (next === 'pour') {
        setMade(wanted);
      }
    }, ms);

    return () => window.clearTimeout(timer);
  }, [phase, wanted]);

  function drop(item: Item) {
    setWanted(item);
    setStep(pours ? 'gulp' : 'idle');
  }

  return {
    drop,
    phase,
    pours,
    shown: working ? made : wanted,
    wanted,
    working,
  };
}
