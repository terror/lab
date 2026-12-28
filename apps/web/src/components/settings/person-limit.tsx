import { DialogForm } from '@/components/shared/dialog-form';
import { Field, FieldError, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { fieldMessage } from '@/lib/data/client';
import { type Person, setLimit, usePeopleUpdate } from '@/lib/data/people';
import { budgetLevel } from '@/lib/data/usage';
import { formatSpend } from '@/lib/format';
import { cn } from '@/lib/utils';
import { useState } from 'react';

const limitStatuses = [400];

export function LimitForm({
  onClose,
  person: { id, limit: saved, name },
}: {
  onClose: () => void;
  person: Person;
}) {
  const [value, setValue] = useState(saved?.toString() ?? '');

  const save = usePeopleUpdate(setLimit, limitStatuses);

  const limit = Number(value);

  const onSubmit = () => {
    save.mutate({ id, limit }, { onSuccess: onClose });
  };

  return (
    <DialogForm
      action='Save'
      description={`When ${name} reaches it, Lab stops answering them until next month.`}
      label='Change limit'
      onCancel={onClose}
      onSubmit={onSubmit}
      ready={limit > 0 && !save.isPending}
      title='Change limit'
    >
      <Field>
        <FieldLabel htmlFor='person-limit'>
          Monthly limit in US dollars
        </FieldLabel>
        <Input
          id='person-limit'
          inputMode='decimal'
          min='0.01'
          onChange={(event) => setValue(event.target.value)}
          step='0.01'
          type='number'
          value={value}
        />
        <FieldError>{fieldMessage(save.error, limitStatuses)}</FieldError>
      </Field>
    </DialogForm>
  );
}

export function Spending({ limit, spent }: Pick<Person, 'limit' | 'spent'>) {
  return (
    <span className='shrink-0 text-muted-foreground tabular-nums'>
      <span
        className={cn(
          'text-foreground',
          budgetLevel({ limit, spent }) === 'over' && 'text-destructive'
        )}
      >
        {formatSpend(spent)}
      </span>
      {limit !== null && ` of ${formatSpend(limit)}`}
    </span>
  );
}
