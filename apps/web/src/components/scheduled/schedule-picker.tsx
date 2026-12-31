import { Button } from '@/components/ui/button';
import {
  Field,
  FieldDescription,
  FieldError,
  FieldLabel,
  FieldTitle,
} from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Pills } from '@/components/ui/pills';
import {
  LAST_DAY_IN_EVERY_MONTH,
  scheduleWords,
  weekdays,
  zoneName,
} from '@lab/protocol/schedules';

import { TimeInput } from './time-input';
import { type Timing, cronOf } from './timing';

const kinds = [
  { label: 'Once', value: 'once' },
  { label: 'Hourly', value: 'hourly' },
  { label: 'Daily', value: 'daily' },
  { label: 'Weekly', value: 'weekly' },
  { label: 'Monthly', value: 'monthly' },
] as const;

const custom = { label: 'Custom', value: 'custom' } as const;

const week = [1, 2, 3, 4, 5, 6, 0];

function DayPicker({
  days,
  onChange,
}: {
  days: readonly number[];
  onChange: (days: number[]) => void;
}) {
  return (
    <fieldset className='flex min-w-0 gap-1'>
      <legend className='sr-only'>Days</legend>
      {week.map((day) => (
        <Button
          key={day}
          aria-label={weekdays[day]}
          aria-pressed={days.includes(day)}
          className='rounded-full text-muted-foreground aria-pressed:border-foreground aria-pressed:text-foreground'
          onClick={() =>
            onChange(
              days.includes(day)
                ? days.filter((chosen) => chosen !== day)
                : [...days, day]
            )
          }
          size='icon'
          type='button'
          variant='outline'
        >
          {weekdays[day]?.charAt(0)}
        </Button>
      ))}
    </fieldset>
  );
}

export function SchedulePicker({
  description,
  here,
  onChange,
  onZoneChange,
  original,
  passed,
  timing,
  timezone,
}: {
  description: string;
  here: string;
  onChange: (timing: Timing) => void;
  onZoneChange: (timezone: string) => void;
  original: Timing['kind'];
  passed: boolean;
  timing: Timing;
  timezone: string;
}) {
  const { date, days, kind, on, time } = timing;

  const cron = cronOf(timing);

  const timed = kind !== 'custom' && kind !== 'hourly';

  return (
    <Field>
      <FieldTitle>Schedule</FieldTitle>
      <Pills
        className='flex-wrap'
        label='Schedule'
        onValueChange={(value) => onChange({ ...timing, kind: value })}
        options={original === 'custom' ? [...kinds, custom] : kinds}
        value={kind}
      />
      {kind === 'weekly' && (
        <DayPicker
          days={days}
          onChange={(chosen) => onChange({ ...timing, days: chosen })}
        />
      )}
      {timed && (
        <div className='mt-3 flex gap-3'>
          {kind === 'monthly' && (
            <Field>
              <FieldLabel htmlFor='task-date'>
                Day, 1 to {LAST_DAY_IN_EVERY_MONTH}
              </FieldLabel>
              <Input
                id='task-date'
                max={LAST_DAY_IN_EVERY_MONTH}
                min={1}
                onChange={(event) =>
                  onChange({ ...timing, date: Number(event.target.value) })
                }
                type='number'
                value={date || ''}
              />
            </Field>
          )}
          {kind === 'once' && (
            <Field>
              <FieldLabel htmlFor='task-on'>Date</FieldLabel>
              <Input
                id='task-on'
                onChange={(event) =>
                  onChange({ ...timing, on: event.target.value })
                }
                type='date'
                value={on ?? ''}
              />
            </Field>
          )}
          <Field>
            <FieldLabel htmlFor='task-time'>Time</FieldLabel>
            <TimeInput
              id='task-time'
              onChange={(next) => onChange({ ...timing, time: next })}
              value={time}
            />
          </Field>
        </div>
      )}
      {kind === 'custom' && (
        <FieldDescription>
          {description}. Ask Lab in the chat to change it, or pick another
          schedule.
        </FieldDescription>
      )}
      {cron && !passed && (
        <FieldDescription>{scheduleWords(cron, timezone)}</FieldDescription>
      )}
      {passed && <FieldError>Pick a time that hasn’t passed yet</FieldError>}
      {timed && here !== timezone && (
        <div>
          <Button
            onClick={() => onZoneChange(here)}
            size='sm'
            type='button'
            variant='outline'
          >
            Use {zoneName(here)}
          </Button>
        </div>
      )}
    </Field>
  );
}
