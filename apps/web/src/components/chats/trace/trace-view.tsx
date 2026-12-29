import { Button } from '@/components/ui/button';
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from '@/components/ui/input-group';
import {
  type TraceTurn,
  costOf,
  everyAction,
  openingAction,
  pathTo,
  runTurns,
  spanOf,
  traceTurns,
} from '@/lib/chat/trace';
import type { TraceStep } from '@/lib/data/trace';
import { formatSpend, plural } from '@/lib/format';
import { useMediaQuery } from '@/lib/media';
import { cn } from '@/lib/utils';
import { Copy, Search } from 'lucide-react';
import { useDeferredValue, useMemo, useState } from 'react';

import { copyWith } from './copy';
import { FailureList } from './failure-list';
import { StepPane } from './step-pane';
import { searchTrace, took, traceText } from './text';
import { TraceHeader } from './trace-header';
import { TurnList } from './turn-list';

function summary(turns: readonly TraceTurn[]) {
  const steps = turns.flatMap((turn) => turn.steps);

  const worked = turns
    .map(({ actions, start }) => spanOf(actions, start))
    .reduce((total, { end, start }) => total + end - start, 0);

  return [
    plural(turns.length, 'turn'),
    plural(steps.length, 'step'),
    took(worked),
    formatSpend(costOf(steps)),
  ].join(' · ');
}

function useTraceState(steps: readonly TraceStep[], run: number | undefined) {
  const all = useMemo(() => traceTurns(steps), [steps]);

  const [whole, setWhole] = useState(run === undefined);

  const own = useMemo(
    () => (run === undefined ? [] : runTurns(all, run)),
    [all, run]
  );

  const scoped = !whole && own.length > 0;

  const turns = scoped ? own : all;

  const [first] = useState(() => openingAction(turns)?.key);

  const [selected, setSelected] = useState(first);

  const [open, setOpen] = useState<ReadonlySet<string>>(
    () => new Set(first === undefined ? [] : pathTo(turns, first))
  );

  const [reading, setReading] = useState(false);

  return {
    action: turns
      .flatMap((turn) => everyAction(turn.actions))
      .find(({ key }) => key === selected),
    all,
    onBack: () => setReading(false),
    onSelect: (key: string) => {
      setSelected(key);
      setOpen((current) => new Set([...current, ...pathTo(turns, key)]));
      setReading(true);
    },
    onToggle: (key: string) =>
      setOpen((current) => current.symmetricDifference(new Set([key]))),
    onWhole: scoped ? () => setWhole(true) : undefined,
    open,
    reading,
    selected,
    turns,
  };
}

export function TraceView({
  id,
  run,
  steps,
}: {
  id: number;
  run?: number;
  steps: readonly TraceStep[];
}) {
  const {
    action,
    all,
    onBack,
    onSelect,
    onToggle,
    onWhole,
    open,
    reading,
    selected,
    turns,
  } = useTraceState(steps, run);

  const wide = useMediaQuery('(min-width: 1024px)');

  const [query, setQuery] = useState('');

  const wanted = useDeferredValue(query);

  const found = useMemo(() => searchTrace(turns, wanted), [turns, wanted]);

  const listed = wide || !reading;

  return (
    <>
      <TraceHeader
        summary={summary(turns)}
        title={onWhole && 'Trace of this run'}
      >
        {onWhole && (
          <Button onClick={onWhole} size='sm' variant='quiet'>
            Show whole chat
          </Button>
        )}
        <InputGroup className='h-7 lg:w-56'>
          <InputGroupAddon>
            <Search aria-hidden='true' className='size-3.5' />
          </InputGroupAddon>
          <InputGroupInput
            aria-label='Find in this trace'
            onChange={(event) => {
              setQuery(event.target.value);
              onBack();
            }}
            placeholder='Find in this trace'
            value={query}
          />
        </InputGroup>
        <Button
          onClick={() => copyWith('Trace copied.', traceText(id, turns))}
          size='sm'
          variant='outline'
        >
          <Copy aria-hidden='true' />
          <span className='max-lg:sr-only'>Copy trace</span>
        </Button>
      </TraceHeader>
      <div className='flex min-h-0 flex-1'>
        {listed && (
          <div
            className={cn(
              'flex min-w-0 flex-col',
              wide ? 'w-7/12 border-r' : 'w-full'
            )}
          >
            <FailureList onSelect={onSelect} turns={turns} />
            <TurnList
              list={{ found, onSelect, onToggle, open, selected }}
              turns={turns}
            />
          </div>
        )}
        {action && (wide || reading) && (
          <StepPane
            action={action}
            key={action.key}
            onBack={wide ? undefined : onBack}
            onSelect={onSelect}
            shown={turns}
            steps={steps}
            turns={all}
          />
        )}
      </div>
    </>
  );
}
