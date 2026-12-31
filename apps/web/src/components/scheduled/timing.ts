import { assertNever } from '@lab/protocol/assert';
import {
  LAST_DAY_IN_EVERY_MONTH,
  chosenWeekdays,
  onceAt,
} from '@lab/protocol/schedules';
import { z } from 'zod';

export const timingSchema = z.object({
  date: z.number(),
  days: z.array(z.number()),
  kind: z.enum(['custom', 'daily', 'hourly', 'monthly', 'once', 'weekly']),
  on: z.string().optional(),
  time: z.string(),
});

export type Timing = z.infer<typeof timingSchema>;

const HOURLY = '0 * * * *';

const CLOCK = /^(\d{1,2}) (\d{1,2}) (\S+) \* (\S+)$/;

const standard = { date: 1, days: [1], time: '09:00' };

function validDate(date: number) {
  return Number.isInteger(date) && date > 0 && date <= LAST_DAY_IN_EVERY_MONTH;
}

export function timingOf(cron: string): Timing {
  const fields = cron.trim().split(/\s+/).join(' ');

  if (fields === HOURLY) {
    return { ...standard, kind: 'hourly' };
  }

  if (onceAt(fields)) {
    const [on = '', time = ''] = fields.split('T');

    return { ...standard, kind: 'once', on, time };
  }

  const [, minute = '', hour = '', day = '', week = ''] =
    CLOCK.exec(fields) ?? [];

  const timed = {
    ...standard,
    time: `${hour.padStart(2, '0')}:${minute.padStart(2, '0')}`,
  };

  if (day === '*') {
    const days = chosenWeekdays(week);

    if (week === '*' || days?.size === 7) {
      return { ...timed, kind: 'daily' };
    }

    if (days) {
      return { ...timed, days: [...days], kind: 'weekly' };
    }
  }

  if (week === '*' && validDate(Number(day))) {
    return { ...timed, date: Number(day), kind: 'monthly' };
  }

  return { ...standard, kind: 'custom' };
}

export function cronOf({ date, days, kind, on, time }: Timing) {
  const [hour, minute] = time.split(':').map(Number);

  const at = `${minute} ${hour}`;

  switch (kind) {
    case 'custom':
      return undefined;
    case 'daily':
      return time ? `${at} * * *` : undefined;
    case 'hourly':
      return HOURLY;
    case 'monthly':
      return time && validDate(date) ? `${at} ${date} * *` : undefined;
    case 'once':
      return on && time ? `${on}T${time}` : undefined;
    case 'weekly':
      return time && days.length > 0
        ? `${at} * * ${days.toSorted((a, b) => a - b).join(',')}`
        : undefined;
    default:
      return assertNever(kind);
  }
}

function nowIn(timezone: string) {
  return new Date()
    .toLocaleString('sv-SE', {
      dateStyle: 'short',
      timeStyle: 'short',
      timeZone: timezone,
    })
    .replace(' ', 'T');
}

export function hasPassed(timing: Timing, timezone: string) {
  const at = timing.kind === 'once' ? cronOf(timing) : undefined;

  return at !== undefined && at <= nowIn(timezone);
}
