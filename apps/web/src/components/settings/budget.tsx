import { CompactLoadError } from '@/components/shared/load-error';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { FieldError } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Meter } from '@/components/ui/meter';
import { fieldMessage } from '@/lib/data/client';
import {
  type Budget,
  budgetLevel,
  budgetQueryOptions,
  useBudgetSave,
  useRemoveBudget,
} from '@/lib/data/usage';
import { useMoment } from '@/lib/feel/moment';
import { notify } from '@/lib/feel/notify';
import { formatSpend } from '@/lib/format';
import { useOpenSettings } from '@/lib/location';
import { usePersistentState } from '@/lib/storage';
import { cn } from '@/lib/utils';
import { useQuery } from '@tanstack/react-query';
import { type SubmitEvent, useEffect, useState } from 'react';
import { z } from 'zod';

const messages = {
  near: 'You’ve used over 80% of your monthly budget.',
  over: 'You’ve passed your monthly budget.',
};

const limitStatuses = [400];

const pouredKey = 'lab:poured';

function Flask({ limit, spent }: { limit: number; spent: number }) {
  const on = useMoment('places.pour').on;

  const [pour] = useState(
    () => window.sessionStorage.getItem(pouredKey) === null
  );

  const poured = pour && on;

  useEffect(() => {
    if (poured) {
      window.sessionStorage.setItem(pouredKey, 'true');
    }
  }, [poured]);

  return (
    <Meter
      label='Monthly budget used'
      pour={pour}
      tone={budgetLevel({ limit, spent })}
      value={spent / limit}
      className='order-first'
      valueText={`${formatSpend(spent)} of ${formatSpend(limit)}`}
      variant='flask'
    />
  );
}

function month() {
  return new Date().toISOString().slice(0, 7);
}

function Spent({ limit, spent }: { limit: number; spent: number }) {
  const level = budgetLevel({ limit, spent });

  return (
    <div className='flex flex-col gap-2'>
      <div className='flex items-baseline justify-between text-sm tabular-nums'>
        <span>
          {formatSpend(spent)}{' '}
          <span className='text-muted-foreground'>
            of {formatSpend(limit)} this month
          </span>
        </span>
        <span className='text-muted-foreground'>
          {Math.round((spent / limit) * 100)}%
        </span>
      </div>
      {level && (
        <p
          role='alert'
          className={cn(
            'text-sm',
            level === 'over' ? 'text-destructive' : 'text-muted-foreground'
          )}
        >
          {messages[level]}
        </p>
      )}
    </div>
  );
}

function BudgetForm({ budget }: { budget: Budget }) {
  const { limit: saved } = budget;

  const [draft, setDraft] = useState<string>();

  const save = useBudgetSave(limitStatuses);
  const remove = useRemoveBudget();

  const value = draft ?? saved?.toString() ?? '';
  const limit = Number(value);
  const pending = save.isPending || remove.isPending;

  const onSubmit = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    save.mutate(limit);
  };

  const onRemove = (previous: number) => {
    setDraft(undefined);
    save.reset();
    remove.mutate(previous);
  };

  return (
    <form className='flex flex-wrap items-center gap-2' onSubmit={onSubmit}>
      <Input
        aria-label='Monthly budget in US dollars'
        className='w-32'
        inputMode='decimal'
        min='0.01'
        onChange={(event) => setDraft(event.target.value)}
        placeholder='$50'
        step='0.01'
        type='number'
        value={value}
      />
      <Button
        disabled={!(limit > 0) || pending}
        size='sm'
        type='submit'
        variant='secondary'
      >
        Save
      </Button>
      {saved !== null && (
        <Button
          disabled={pending}
          onClick={() => onRemove(saved)}
          size='sm'
          type='button'
          variant='ghost'
        >
          Remove
        </Button>
      )}
      <FieldError className='w-full'>
        {fieldMessage(save.error, limitStatuses)}
      </FieldError>
    </form>
  );
}

export function BudgetPanel() {
  const budget = useQuery(budgetQueryOptions);

  if (budget.isLoadingError) {
    return (
      <Card variant='outline'>
        <CompactLoadError
          onRetry={() => budget.refetch()}
          subject='your budget'
        />
      </Card>
    );
  }

  if (!budget.data) {
    return null;
  }

  const { cap, limit, spent } = budget.data;

  return (
    <Card className='gap-4' variant='outline'>
      <div className='flex items-start gap-5'>
        <div className='flex min-w-0 flex-1 flex-col gap-4'>
          <div className='flex flex-col gap-1'>
            <h2 className='text-sm font-medium'>Monthly budget</h2>
            <p className='text-sm text-muted-foreground'>
              Get an alert at 80% and 100% of a monthly spend limit.
              {cap !== null &&
                ` Lab stops answering at ${formatSpend(cap)} a month.`}
            </p>
          </div>
          {limit !== null && <Spent limit={limit} spent={spent} />}
        </div>
        {limit !== null && <Flask limit={limit} spent={spent} />}
      </div>
      <BudgetForm budget={budget.data} />
    </Card>
  );
}

const alertedSchema = z.string().optional();

export function BudgetAlert() {
  const budget = useQuery(budgetQueryOptions);
  const [alerted, setAlerted] = usePersistentState(
    'budget-alert',
    alertedSchema,
    undefined
  );

  const openSettings = useOpenSettings();

  const level = budget.data && budgetLevel(budget.data);

  useEffect(() => {
    if (!level) {
      return;
    }

    const key = `${month()}:${level}`;

    if (alerted === key) {
      return;
    }

    notify(messages[level], {
      action: {
        label: 'View usage',
        onClick: () => openSettings('usage'),
      },
      duration: 10_000,
      id: 'budget',
    });

    setAlerted(key);
  }, [alerted, level, openSettings, setAlerted]);

  return null;
}
