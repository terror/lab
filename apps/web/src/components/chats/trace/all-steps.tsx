import { Button } from '@/components/ui/button';
import { Dot } from '@/components/ui/dot';
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from '@/components/ui/input-group';
import { type TraceTurn, costOf, everyAction, spanOf } from '@/lib/chat/trace';
import { formatSpend } from '@/lib/format';
import { Search } from 'lucide-react';
import { useDeferredValue, useState } from 'react';

import { rowClass } from './story-view';
import { actionTitle, mentions, took } from './text';

export function AllSteps({
  onStep,
  title,
  turn,
}: {
  onStep: (key: string) => void;
  title: string;
  turn: TraceTurn;
}) {
  const [query, setQuery] = useState('');

  const wanted = useDeferredValue(query);

  const found = everyAction(turn.actions).filter((action) =>
    mentions(action, wanted)
  );

  const { end, start } = spanOf(turn.actions, turn.start);

  return (
    <>
      <h2 className='mx-3 text-lg/relaxed font-medium'>{title}</h2>
      <p className='mx-3 mb-4 text-xs text-muted-foreground tabular-nums'>
        {took(end - start)} · {formatSpend(costOf(turn.steps))}
      </p>
      <InputGroup className='mx-3 mb-3 w-auto'>
        <InputGroupAddon>
          <Search aria-hidden='true' className='size-3.5' />
        </InputGroupAddon>
        <InputGroupInput
          aria-label='Find a step'
          onChange={(event) => setQuery(event.target.value)}
          placeholder='Find a step'
          value={query}
        />
      </InputGroup>
      {found.length === 0 && (
        <p className='mx-3 text-muted-foreground'>No step mentions that.</p>
      )}
      <ul>
        {found.map((action, index) => {
          const agent = action.step.agent?.title;

          const before = found[index - 1]?.step.agent?.title;

          return (
            <li key={action.key}>
              {agent !== before && (
                <h3 className='px-3 pt-5 pb-1 text-xs text-muted-foreground'>
                  {agent ?? 'Lab'}
                </h3>
              )}
              <Button
                className={rowClass}
                onClick={() => onStep(action.key)}
                variant='ghost'
              >
                {action.failed && <Dot tone='failed' />}
                <span className='min-w-0 flex-1 truncate'>
                  {actionTitle(action)}
                </span>
                <span className='text-xs text-muted-foreground tabular-nums'>
                  {action.failed && 'failed '}
                  {action.end > action.start && took(action.end - action.start)}
                </span>
              </Button>
            </li>
          );
        })}
      </ul>
    </>
  );
}
