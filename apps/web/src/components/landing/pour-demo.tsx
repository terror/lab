import { Button } from '@/components/ui/button';
import { CometPrint } from '@/components/ui/comet-print';
import { PourFlask, type PourPhase } from '@/components/ui/pour-flask';
import { useMoment } from '@/lib/feel/moment';
import { cn } from '@/lib/utils';
import { type ReactNode, useEffect, useState } from 'react';

import { DemoCard } from './demo-card';
import { DinnerTask } from './dinner-task';
import { SofaFit } from './sofa-fit';

type Request = 'comet' | 'dinner' | 'sofa';

const requests: {
  caption: string;
  name: Request;
  text: string;
  working: string;
}[] = [
  {
    caption: 'An app that measures',
    name: 'sofa',
    text: '“Will the sofa fit?”',
    working: 'Building an app',
  },
  {
    caption: 'A scheduled task',
    name: 'dinner',
    text: '“Dinner ideas at 5 PM”',
    working: 'Setting a scheduled task',
  },
  {
    caption: 'An image',
    name: 'comet',
    text: '“Draw me a comet”',
    working: 'Making an image',
  },
];

const results: Record<Request, ReactNode> = {
  comet: <CometPrint />,
  dinner: <DinnerTask />,
  sofa: <SofaFit />,
};

const steps = {
  brew: { ms: 800, next: 'pour' },
  gulp: { ms: 300, next: 'brew' },
  pour: { ms: 860, next: 'idle' },
} as const satisfies Record<
  Exclude<PourPhase, 'idle'>,
  { ms: number; next: PourPhase }
>;

export function PourDemo() {
  const pours = useMoment('landing.pour').on;
  const [step, setStep] = useState<PourPhase>('idle');
  const [made, setMade] = useState<Request>('sofa');
  const [wanted, setWanted] = useState<Request>('sofa');

  const phase = pours ? step : 'idle';
  const working = phase === 'gulp' || phase === 'brew';
  const shown = working ? made : wanted;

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

  const request = requests.find(({ name }) => name === wanted);

  return (
    <DemoCard
      label='Three things to ask for'
      title={working ? request?.working : request?.caption}
    >
      <div className='flex flex-col gap-3 px-4 pt-3 pb-4 md:flex-row md:justify-between md:px-5 md:pb-5'>
        <div className='flex justify-between gap-2 md:w-60 md:flex-col'>
          <fieldset className='flex min-w-0 flex-1 flex-col gap-2 md:flex-none'>
            <legend className='sr-only'>Choose a request</legend>
            {requests.map(({ name, text }) => (
              <Button
                key={name}
                aria-pressed={name === wanted}
                className='h-auto min-h-11 justify-start px-3 text-left text-base whitespace-normal aria-pressed:bg-background aria-pressed:text-foreground md:px-3.5 dark:aria-pressed:bg-muted'
                onClick={() => {
                  if (name !== wanted) {
                    setWanted(name);
                    setStep(phase === 'brew' ? 'brew' : 'gulp');
                  }
                }}
                variant='quiet'
              >
                {text}
              </Button>
            ))}
          </fieldset>
          <PourFlask className='self-end' phase={phase} />
        </div>
        <div className='h-66 w-full max-w-100 self-center overflow-hidden rounded-menu bg-background md:h-70 md:w-100 dark:bg-card'>
          <div
            data-phase={phase}
            data-slot='poured'
            className={cn(
              'h-full transition-opacity duration-base',
              working && 'invisible opacity-0'
            )}
          >
            {results[shown]}
          </div>
        </div>
      </div>
    </DemoCard>
  );
}
