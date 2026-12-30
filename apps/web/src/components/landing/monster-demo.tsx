import { Checkbox } from '@/components/ui/checkbox';
import { Monster } from '@/components/ui/monster';
import { useMoment } from '@/lib/feel/moment';
import { cn } from '@/lib/utils';
import {
  useEffect,
  useEffectEvent,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';

import { DemoCard } from './demo-card';

const FLY = { duration: 560, easing: 'cubic-bezier(0.3, 0, 0.6, 1)' };

const LAND_MS = 550;

const CHEWS = 4;

const CHEW_MS = 130;

const VISIT_MS = 3_000;

const LAST = 'Set the table';

const texts = [
  'Take out the bins',
  'Water the plants',
  'Empty the dishwasher',
  LAST,
];

type Eater = 'Maya' | 'You';

function mealOf(text: string, by: Eater, last: boolean) {
  const meal =
    by === 'You' ? `Ate “${text}”.` : `${by} ticked “${text}” on her phone.`;

  return last ? `${meal} Nothing left until tomorrow.` : meal;
}

export function MonsterDemo({ onEaten }: { onEaten: (eaten: number) => void }) {
  const id = useId();
  const flies = useMoment('landing.feed').on;
  const home = useRef<HTMLDivElement>(null);
  const room = useRef<HTMLDivElement>(null);
  const crumb = useRef<HTMLSpanElement>(null);
  const [done, setDone] = useState<Partial<Record<string, Eater>>>({});
  const [flying, setFlying] = useState<string>();
  const [bites, setBites] = useState(0);
  const [meals, setMeals] = useState(0);
  const [told, setTold] = useState('Tick a chore and it gets eaten.');
  const [visit, setVisit] = useState<'done' | 'due'>();

  const eaten = texts.filter((text) => done[text] && text !== flying).length;
  const full = eaten === texts.length;

  function land(text: string, by: Eater, last: boolean) {
    setFlying(undefined);
    setBites(flies ? CHEWS : 0);
    setMeals((count) => count + 1);
    setTold(mealOf(text, by, last));
  }

  function feed(text: string, by: Eater) {
    const next = { ...done, [text]: by };

    setDone(next);
    onEaten(Object.keys(next).length);

    if (flies) {
      setFlying(text);
    } else {
      land(text, by, Object.keys(next).length === texts.length);
    }
  }

  function giveBack(text: string) {
    const { [text]: _, ...rest } = done;

    setDone(rest);
    onEaten(Object.keys(rest).length);
    setFlying(flying === text ? undefined : flying);
    setMeals(meals + 1);
    setTold(`Gave back “${text}”, slightly damp.`);
  }

  const arrive = useEffectEvent((text: string) => {
    const by = done[text];

    if (by) {
      land(text, by, Object.keys(done).length === texts.length);
    }
  });

  const drop = useEffectEvent(() => {
    setVisit('done');

    if (!done[LAST]) {
      feed(LAST, 'Maya');
    }
  });

  useLayoutEffect(() => {
    const row =
      flying && home.current?.querySelector(`[data-chore="${flying}"]`);

    if (!row || !home.current || !room.current || !crumb.current) {
      return undefined;
    }

    const base = home.current.getBoundingClientRect();
    const from = row.getBoundingClientRect();
    const to = room.current.getBoundingClientRect();
    const { offsetHeight, offsetWidth } = crumb.current;
    const startX = from.left - base.left + 22;
    const startY = from.top - base.top + (from.height - offsetHeight) / 2;
    const endX = to.left - base.left + (to.width - offsetWidth) / 2;
    const endY = to.bottom - base.top - 90 - offsetHeight / 2;

    const place = (x: number, y: number, size: number) =>
      `translate(${x}px, ${y}px) scale(${size})`;

    const animation = crumb.current.animate(
      [
        { transform: place(startX, startY, 1) },
        {
          offset: 0.55,
          transform: place(
            (startX + endX) / 2,
            Math.min(startY, endY) - 28,
            0.8
          ),
        },
        { transform: place(endX, endY, 0.12) },
      ],
      { ...FLY, fill: 'both' }
    );

    const timer = window.setTimeout(() => arrive(flying), LAND_MS);

    return () => {
      window.clearTimeout(timer);
      animation.cancel();
    };
  }, [flying]);

  useEffect(() => {
    if (bites === 0) {
      return undefined;
    }

    const timer = window.setTimeout(() => setBites(bites - 1), CHEW_MS);

    return () => window.clearTimeout(timer);
  }, [bites]);

  useEffect(() => {
    if (visit !== 'due') {
      return undefined;
    }

    const timer = window.setTimeout(() => drop(), VISIT_MS);

    return () => window.clearTimeout(timer);
  }, [visit]);

  const chewing = bites % 2 === 1 ? 'open' : 'chewing';
  const resting = full ? 'happy' : 'hungry';
  const closed = bites > 0 ? chewing : resting;

  return (
    <DemoCard label='Chore monster'>
      <div
        ref={home}
        className='relative grid gap-2 px-4 pt-3 pb-4 md:grid-cols-2 md:gap-5 md:px-5 md:pb-5'
      >
        <div
          ref={room}
          className='flex min-h-52.5 items-end justify-center rounded-menu bg-linear-to-t from-foreground/12 from-12% to-foreground/5 to-12% pb-5 md:min-h-60'
        >
          <Monster
            key={meals}
            className='h-45.5 w-31.5'
            eaten={eaten}
            eyes={full && bites === 0 ? 'shut' : 'open'}
            fed={meals > 0}
            label={
              full
                ? 'A pixel monster, full and content'
                : 'A pixel monster, still hungry'
            }
            mouth={flying ? 'open' : closed}
          />
        </div>
        <div className='flex min-w-0 flex-col'>
          {texts.map((text) => (
            <label
              key={text}
              className='flex min-h-11 cursor-pointer items-center gap-3 text-base/6'
              data-chore={text}
              htmlFor={`${id}-${text}`}
            >
              <Checkbox
                checked={done[text] !== undefined}
                id={`${id}-${text}`}
                onCheckedChange={() => {
                  if (done[text]) {
                    giveBack(text);
                    return;
                  }

                  feed(text, 'You');
                  setVisit(visit ?? 'due');
                }}
              />
              <span
                className={cn(
                  'transition-colors duration-base',
                  done[text] && 'text-muted-foreground line-through'
                )}
              >
                {text}
              </span>
              <span className='ml-auto text-sm text-muted-foreground'>
                {done[text]}
              </span>
            </label>
          ))}
          <p
            aria-live='polite'
            className='mt-auto min-h-11 text-sm/5.5 text-pretty text-muted-foreground'
          >
            {told}
          </p>
        </div>
        {flying && (
          <span
            ref={crumb}
            aria-hidden='true'
            className='pointer-events-none absolute top-0 left-0 rounded-control bg-primary px-2.5 py-1 text-sm whitespace-nowrap text-primary-foreground'
          >
            {flying}
          </span>
        )}
      </div>
    </DemoCard>
  );
}
