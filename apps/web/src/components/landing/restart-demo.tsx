import { Button } from '@/components/ui/button';
import { Dot } from '@/components/ui/dot';
import { StatusIcon } from '@/components/ui/status-icon';
import { TraceIcon, TraceLine, TraceTitle } from '@/components/ui/trace';
import { cn } from '@/lib/utils';
import { useEffect, useState } from 'react';

import {
  advance,
  begin,
  busy,
  jobs,
  ready,
  restart,
  type Demo,
} from './restart';

const TICK_MS = 240;

const COLUMNS = 48;

const lines = {
  done: undefined,
  failed: 'error',
  pending: undefined,
  running: 'running',
} as const;

const columns = Array.from({ length: COLUMNS }, (_, index) => index);

function newsOf(demo: Demo) {
  if (demo.down > 0) {
    return demo.jobs.length > 0
      ? 'Lab is restarting. The run is saved.'
      : 'Lab is restarting.';
  }

  if (demo.jobs.length > 0) {
    return demo.tab ? 'Working.' : 'Working, with nobody watching.';
  }

  if (demo.log.length > 0) {
    return demo.tab ? 'Finished.' : 'Finished. Open the tab to read it.';
  }

  return 'Start it, then get in its way.';
}

function Lane({ label, marks }: { label: string; marks: string[] }) {
  return (
    <div className='flex flex-col gap-1.5 md:flex-row md:items-center md:gap-4'>
      <span className='w-20 shrink-0 text-sm'>{label}</span>
      <span aria-hidden='true' className='flex h-5 min-w-0 gap-px md:flex-1'>
        {columns.map((column) => (
          <span
            key={column}
            className={cn('flex-1', marks[column] ?? 'bg-foreground/8')}
          />
        ))}
      </span>
    </div>
  );
}

function Row({
  note,
  status,
  title,
}: {
  note?: string | false;
  status: 'done' | 'failed' | 'pending' | 'running';
  title: string;
}) {
  return (
    <TraceLine className='h-6.5' status={lines[status]}>
      <TraceIcon>
        {status === 'pending' ? (
          <Dot tone='off' />
        ) : (
          <StatusIcon status={status} />
        )}
      </TraceIcon>
      <TraceTitle>{title}</TraceTitle>
      {note && <span className='shrink-0'>· {note}</span>}
    </TraceLine>
  );
}

export function RestartDemo() {
  const [demo, setDemo] = useState(ready);

  const running = busy(demo);

  useEffect(() => {
    if (!running) {
      return undefined;
    }

    const timer = window.setInterval(() => setDemo(advance), TICK_MS);

    return () => window.clearInterval(timer);
  }, [running]);

  const strip = demo.strip.slice(-COLUMNS);

  const started = demo.log.length > 0 || running;

  return (
    <div className='flex w-full min-w-0 flex-col gap-6 bench:max-w-160'>
      <div className='flex flex-wrap gap-2'>
        <Button className='h-11 px-4 text-base' onClick={() => setDemo(begin)}>
          {started ? 'Start again' : 'Start a run'}
        </Button>
        <Button
          className='h-11 px-4 text-base'
          onClick={() => setDemo({ ...demo, tab: !demo.tab })}
          variant='secondary'
        >
          {demo.tab ? 'Close the tab' : 'Open the tab'}
        </Button>
        <Button
          className='h-11 px-4 text-base'
          onClick={() => setDemo(restart)}
          variant='secondary'
        >
          Restart Lab
        </Button>
      </div>
      <div className='flex flex-col gap-3 md:gap-2'>
        <Lane
          label='Your tab'
          marks={strip.map(({ tab }) =>
            tab ? 'bg-foreground/40' : 'bg-foreground/8'
          )}
        />
        <Lane
          label='Lab'
          marks={strip.map((tick) =>
            tick.lab ? 'bg-foreground' : 'bg-foreground/8'
          )}
        />
        <Lane
          label='The run'
          marks={strip.map(({ run }) =>
            run ? 'bg-status-live' : 'bg-foreground/8'
          )}
        />
      </div>
      <div className='flex min-h-44 flex-col gap-1'>
        <p aria-live='polite' className='mb-1 text-base font-medium'>
          {newsOf(demo)}
        </p>
        {demo.log.map(({ failed, title }, index) => (
          <Row
            key={index}
            note={failed && 'cut off by the restart'}
            status={failed ? 'failed' : 'done'}
            title={title}
          />
        ))}
        {(started ? demo.jobs : jobs).map(({ title }, index) => (
          <Row
            key={title}
            status={
              running && demo.down === 0 && index === 0 ? 'running' : 'pending'
            }
            title={title}
          />
        ))}
      </div>
    </div>
  );
}
