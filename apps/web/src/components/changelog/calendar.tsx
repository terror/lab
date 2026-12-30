import { LevelFlask } from '@/components/ui/level-flask';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import { plural } from '@/lib/format';
import { Link } from '@tanstack/react-router';

import type { Month } from './changes';
import { dayName, daysIn, monthName } from './dates';

const cell = 'flex flex-col items-center gap-1 rounded-control py-1.5';

function CalendarDay({
  busiest,
  count,
  date,
}: {
  busiest: number;
  count: number;
  date: string;
}) {
  const contents = (
    <>
      <LevelFlask level={count / busiest} />
      <span className='text-xs text-muted-foreground tabular-nums'>
        {Number(date.slice(-2))}
      </span>
    </>
  );

  if (count === 0) {
    return (
      <span aria-hidden='true' className={cell}>
        {contents}
      </span>
    );
  }

  const changes = plural(count, 'change');

  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Link
          aria-label={`${dayName(date)}, ${changes}`}
          className={`${cell} transition-colors hover:bg-muted`}
          hash={date}
          to='/changelog'
        >
          {contents}
        </Link>
      </TooltipTrigger>
      <TooltipContent>{changes}</TooltipContent>
    </Tooltip>
  );
}

export function Calendar({
  busiest,
  month: { days, month },
}: {
  busiest: number;
  month: Month;
}) {
  const counts = new Map(
    days.map(({ changes, date }) => [date, changes.length])
  );

  const { days: dates, offset } = daysIn(month);

  return (
    <nav
      aria-label={`Days in ${monthName(month)}`}
      className='-mx-1 mt-3 grid max-w-80 grid-cols-7'
    >
      {offset > 0 && <span style={{ gridColumn: `span ${offset}` }} />}
      {dates.map((date) => (
        <CalendarDay
          key={date}
          busiest={busiest}
          count={counts.get(date) ?? 0}
          date={date}
        />
      ))}
    </nav>
  );
}
