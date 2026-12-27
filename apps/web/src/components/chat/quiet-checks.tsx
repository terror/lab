import { RunsSheet } from '@/components/scheduled/runs-sheet';
import { Button } from '@/components/ui/button';
import { ReadOnly } from '@/lib/chat/read-only';
import type { Row } from '@/lib/chat/transcript';
import { schedulesQueryOptions } from '@/lib/data/schedules';
import { dayTime } from '@/lib/time';
import { useQuery } from '@tanstack/react-query';
import { useContext, useState } from 'react';

type Checks = Extract<Row, { kind: 'checks' }>;

function words({ count, last }: Checks) {
  const checked = count === 1 ? 'once' : `${count} times`;

  if (last === undefined) {
    return `Checked ${checked}, nothing new`;
  }

  const { day, time } = dayTime(last);

  return `Checked ${checked}, nothing new · last ${day === 'today' ? 'at' : day} ${time}`;
}

export function QuietChecks({ row }: { row: Checks }) {
  const reader = useContext(ReadOnly);

  const schedules = useQuery({ ...schedulesQueryOptions, enabled: !reader });

  const [open, setOpen] = useState(false);

  const task = schedules.data?.tasks.find(({ id }) => id === row.task);

  return (
    <div className='flex items-center gap-3 text-xs text-muted-foreground'>
      <span className='h-px flex-1 bg-border' />
      {task ? (
        <Button
          className='h-auto px-0 text-xs font-normal'
          onClick={() => setOpen(true)}
          size='sm'
          variant='quiet'
        >
          {words(row)}
        </Button>
      ) : (
        words(row)
      )}
      <span className='h-px flex-1 bg-border' />
      {task && (
        <RunsSheet
          now={schedules.dataUpdatedAt}
          onOpenChange={setOpen}
          open={open}
          task={task}
        />
      )}
    </div>
  );
}
