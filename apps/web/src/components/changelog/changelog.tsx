import { Frame } from '@/components/docs/frame';
import { EmptyState } from '@/components/ui/empty-state';
import { SearchField } from '@/components/ui/search-field';
import { emptyCopy } from '@/lib/feel/voice';
import { useHashScroll } from '@/lib/hash-scroll';
import { usePageTitle } from '@/lib/page-title';
import { type Change, matching } from '@lab/protocol/changelog';
import { memo, useDeferredValue, useMemo, useState } from 'react';

import { Calendar } from './calendar';
import { type Month, byMonth, changelog } from './changes';
import { monthName, weekdayName } from './dates';
import { Recording } from './recording';

function counted(count: number) {
  return `${count.toLocaleString('en-US')} ${count === 1 ? 'change' : 'changes'}`;
}

function Description({ children }: { children: string }) {
  return (
    <p className='mt-1 text-pretty text-muted-foreground'>
      {children.split('`').map((part, index) =>
        index % 2 === 1 ? (
          <code key={index} className='font-mono text-sm text-foreground'>
            {part}
          </code>
        ) : (
          part
        )
      )}
    </p>
  );
}

function Entry({ change }: { change: Change }) {
  return (
    <li>
      <h4 className='font-medium text-pretty'>{change.title}</h4>
      <Description>{change.description}</Description>
      {change.video && <Recording title={change.title} url={change.video} />}
    </li>
  );
}

const Months = memo(function Months({
  busiest,
  months,
}: {
  busiest: number;
  months: Month[];
}) {
  return months.map((month) => (
    <section
      key={month.month}
      className='mt-14 flex flex-col gap-10 md:flex-row md:gap-16'
    >
      <div className='w-full shrink-0 self-start md:sticky md:top-10 md:w-64'>
        <h2 className='text-xl font-semibold tracking-tight'>
          {monthName(month.month)}
        </h2>
        <p className='text-sm text-muted-foreground'>{counted(month.count)}</p>
        <Calendar busiest={busiest} month={month} />
      </div>
      <div className='flex max-w-2xl min-w-0 flex-1 flex-col gap-14'>
        {month.days.map(({ changes, date }) => (
          <section key={date} className='scroll-mt-10' id={date}>
            <h3 className='text-sm font-medium text-muted-foreground'>
              {weekdayName(date)}
            </h3>
            <ul className='mt-4 flex flex-col gap-7'>
              {changes.map((change) => (
                <Entry key={change.number} change={change} />
              ))}
            </ul>
          </section>
        ))}
      </div>
    </section>
  ));
});

export function Changelog({ changes = changelog }: { changes?: Change[] }) {
  const [search, setSearch] = useState('');
  const wanted = useDeferredValue(search);

  usePageTitle('Changelog');
  useHashScroll();

  const busiest = useMemo(
    () =>
      Math.max(
        ...byMonth(changes).flatMap(({ days }) =>
          days.map((day) => day.changes.length)
        )
      ),
    [changes]
  );

  const shown = useMemo(() => matching(changes, wanted), [changes, wanted]);
  const months = useMemo(() => byMonth(shown), [shown]);

  return (
    <Frame label='Changelog' to='/changelog'>
      <main className='pt-6 pb-24 md:pt-10'>
        <h1 className='text-3xl/9 font-semibold tracking-tight text-balance md:text-4xl/11'>
          Changelog
        </h1>
        <p className='mt-4 max-w-2xl text-pretty text-muted-foreground'>
          Everything that changed in Lab, newest first. Each flask is a day, and
          the fuller it is, the more changed.
        </p>
        <div className='mt-6 flex flex-wrap items-center gap-x-4 gap-y-2'>
          <SearchField
            className='w-full sm:w-72'
            label='Search changes'
            onChange={setSearch}
            placeholder='Search'
            value={search}
          />
          <output className='text-sm text-muted-foreground'>
            {counted(shown.length)}
          </output>
        </div>
        {months.length === 0 && (
          <EmptyState className='mt-14' {...emptyCopy('changes')} />
        )}
        <Months busiest={busiest} months={months} />
      </main>
    </Frame>
  );
}
