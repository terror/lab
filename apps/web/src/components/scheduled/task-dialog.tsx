import { DialogForm } from '@/components/shared/dialog-form';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import {
  Field,
  FieldDescription,
  FieldGroup,
  FieldLabel,
  FieldTitle,
} from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Pills } from '@/components/ui/pills';
import { Textarea } from '@/components/ui/textarea';
import { computerPlacesQueryOptions } from '@/lib/data/computer';
import {
  type ScheduledTask,
  changeTask,
  currentTimezone,
  useScheduleAction,
} from '@/lib/data/schedules';
import { changed, useFormDraft } from '@/lib/form-draft';
import { openWithoutKeyboard } from '@/lib/keyboard';
import { computerPlaces } from '@lab/protocol/details';
import {
  SCHEDULE_PROMPT_LENGTH,
  SCHEDULE_TITLE_LENGTH,
} from '@lab/protocol/lengths';
import { useQuery } from '@tanstack/react-query';
import { z } from 'zod';

import { SchedulePicker } from './schedule-picker';
import { tellOptions } from './task-words';
import { cronOf, hasPassed, timingOf, timingSchema } from './timing';

const fieldsSchema = z.object({
  computer: z.enum(computerPlaces),
  prompt: z.string(),
  quiet: z.boolean(),
  timezone: z.string(),
  timing: timingSchema,
  title: z.string(),
});

type Fields = z.infer<typeof fieldsSchema>;

const draftSchema = fieldsSchema.optional();

const placeOptions = [
  { label: 'Lab’s computer', value: 'cloud' },
  { label: 'Your Mac', value: 'mac' },
] as const;

function changesTo(saved: Fields, next: Fields) {
  const cron = cronOf(next.timing);

  return {
    computer: changed(next.computer, saved.computer),
    cron: changed(cron, cronOf(saved.timing)),
    prompt: changed(next.prompt.trim(), saved.prompt),
    quiet: changed(next.quiet, saved.quiet),
    timezone: cron && changed(next.timezone, saved.timezone),
    title: changed(next.title.trim(), saved.title),
  } satisfies Record<
    Exclude<keyof Parameters<typeof changeTask>[0], 'enabled' | 'id'>,
    unknown
  >;
}

function TaskForm({
  onClose,
  task,
}: {
  onClose: () => void;
  task: ScheduledTask;
}) {
  const saved: Fields = {
    computer: task.computer ?? 'cloud',
    prompt: task.prompt,
    quiet: task.quiet ?? false,
    timezone: task.timezone,
    timing: timingOf(task.cron),
    title: task.title,
  };

  const {
    discard,
    from,
    setValue,
    settle,
    value: fields,
  } = useFormDraft(`task:${task.id}`, draftSchema, saved, true);

  const { computer, prompt, quiet, timezone, timing, title } = fields;

  const { data: places } = useQuery(computerPlacesQueryOptions);

  const save = useScheduleAction((next: Fields) =>
    changeTask({ ...changesTo(from, next), id: task.id })
  );

  const edit = (change: Partial<Fields>) => setValue({ ...fields, ...change });

  const passed =
    changesTo(saved, fields).cron !== undefined && hasPassed(timing, timezone);

  const complete =
    !passed &&
    title.trim() &&
    prompt.trim() &&
    (timing.kind === 'custom' || cronOf(timing));

  const onCancel = () => {
    discard();
    onClose();
  };

  const onSubmit = () => {
    save.mutate(fields, {
      onSuccess: () => {
        settle(fields);
        onClose();
      },
    });
  };

  return (
    <DialogForm
      action='Save'
      description='Changes apply from the next run.'
      label='Scheduled task'
      onCancel={onCancel}
      onSubmit={onSubmit}
      ready={Boolean(complete) && !save.isPending}
      title={`Edit ${task.title}`}
    >
      <FieldGroup>
        <Field>
          <FieldLabel htmlFor='task-title'>Name</FieldLabel>
          <Input
            autoComplete='off'
            data-1p-ignore
            id='task-title'
            maxLength={SCHEDULE_TITLE_LENGTH}
            onChange={(event) => edit({ title: event.target.value })}
            value={title}
          />
        </Field>
        <Field>
          <FieldLabel htmlFor='task-prompt'>Prompt</FieldLabel>
          <Textarea
            className='max-h-48 min-h-24'
            id='task-prompt'
            maxLength={SCHEDULE_PROMPT_LENGTH}
            onChange={(event) => edit({ prompt: event.target.value })}
            value={prompt}
          />
        </Field>
        <SchedulePicker
          description={task.description}
          here={currentTimezone()}
          onChange={(next) => edit({ timing: next })}
          onZoneChange={(next) => edit({ timezone: next })}
          original={saved.timing.kind}
          passed={passed}
          timing={timing}
          timezone={timezone}
        />
        {places?.cloud && (places.mac || saved.computer === 'mac') && (
          <Field>
            <FieldTitle>Computer</FieldTitle>
            <Pills
              label='Computer'
              onValueChange={(next) => edit({ computer: next })}
              options={placeOptions}
              value={computer}
            />
            {computer === 'mac' && (
              <FieldDescription>
                Runs need the Lab app open on your Mac.
              </FieldDescription>
            )}
          </Field>
        )}
        {timing.kind !== 'once' && (
          <Field>
            <FieldTitle>Tell me</FieldTitle>
            <Pills
              label='Tell me'
              onValueChange={(next) => edit({ quiet: next === 'changes' })}
              options={tellOptions}
              value={quiet ? 'changes' : 'every'}
            />
          </Field>
        )}
      </FieldGroup>
    </DialogForm>
  );
}

export function TaskDialog({
  onOpenChange,
  open,
  task,
}: {
  onOpenChange: (open: boolean) => void;
  open: boolean;
  task: ScheduledTask;
}) {
  return (
    <Dialog onOpenChange={onOpenChange} open={open}>
      <DialogContent
        className='sm:max-w-lg'
        onOpenAutoFocus={openWithoutKeyboard}
      >
        <TaskForm onClose={() => onOpenChange(false)} task={task} />
      </DialogContent>
    </Dialog>
  );
}
