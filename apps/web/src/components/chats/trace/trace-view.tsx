import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  type TraceTurn,
  everyAction,
  runTurns,
  traceTurns,
} from '@/lib/chat/trace';
import { copyWith } from '@/lib/clipboard';
import type { Trace } from '@/lib/data/trace';
import { plural } from '@/lib/format';
import { cn } from '@/lib/utils';
import { ChevronDown, ChevronLeft, Copy } from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';

import { AllSteps } from './all-steps';
import { StepView } from './step-view';
import { openingTurn, statusOf, verdictOf } from './story';
import { StoryView } from './story-view';
import { stepText, traceText, turnTitle } from './text';

type Page = { step?: string };

function RunPicker({
  id,
  onPick,
  trace,
  turn,
  turns,
}: {
  id: number;
  onPick: (key: string) => void;
  trace: Trace;
  turn: TraceTurn;
  turns: readonly TraceTurn[];
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          className='min-w-0 shrink px-3 font-normal text-muted-foreground pointer-coarse:min-h-11'
          size='sm'
          variant='ghost'
        >
          <span className='truncate'>{turnTitle(turn)}</span>
          <ChevronDown aria-hidden='true' />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent className='w-90 max-w-full'>
        <DropdownMenuRadioGroup onValueChange={onPick} value={turn.key}>
          {turns.toReversed().map((each) => {
            const { red, text } = verdictOf(each, statusOf(turns, each, trace));

            return (
              <DropdownMenuRadioItem key={each.key} value={each.key}>
                <span className='min-w-0'>
                  <span className='block truncate'>{turnTitle(each)}</span>
                  <span
                    className={cn(
                      'block truncate text-xs text-muted-foreground',
                      red && 'text-destructive'
                    )}
                  >
                    {text}
                  </span>
                </span>
              </DropdownMenuRadioItem>
            );
          })}
        </DropdownMenuRadioGroup>
        <DropdownMenuSeparator />
        <DropdownMenuItem
          onSelect={() => copyWith('Trace copied.', traceText(id, turns))}
        >
          <Copy aria-hidden='true' />
          Copy the whole trace
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function usePages() {
  const [pages, setPages] = useState<readonly Page[]>([]);

  const from = useRef<Element[]>([]);

  return {
    onBack: () => {
      flushSync(() => setPages(pages.slice(0, -1)));

      const element = from.current.pop();

      if (element instanceof HTMLElement) {
        element.focus();
      }
    },
    onOpen: (page: Page) => {
      if (document.activeElement) {
        from.current.push(document.activeElement);
      }

      setPages([...pages, page]);
    },
    pages,
  };
}

function Run({
  id,
  onPick,
  trace,
  turn,
  turns,
}: {
  id: number;
  onPick: (key: string) => void;
  trace: Trace;
  turn: TraceTurn;
  turns: readonly TraceTurn[];
}) {
  const { onBack, onOpen, pages } = usePages();

  const back = useRef<HTMLButtonElement>(null);

  const actions = everyAction(turn.actions);

  const steps = `All ${plural(actions.length, 'step')}`;

  const actionOf = ({ step }: Page) => actions.find(({ key }) => key === step);

  const open = (page: Page) => {
    flushSync(() => onOpen(page));

    back.current?.focus();
  };

  const onStep = (step: string) => open({ step });

  const page = pages.at(-1);

  const onCopy = () => {
    const action = page && actionOf(page);

    if (action) {
      copyWith('Step copied.', stepText(turns, action));
    } else {
      copyWith('Trace copied.', traceText(id, [turn]));
    }
  };

  const bodyClass =
    'min-h-0 flex-1 animate-in overflow-y-auto px-3 pt-2 pb-8 duration-base fade-in slide-in-from-bottom-1';

  return (
    <>
      <div className='flex h-13 shrink-0 items-center gap-1 pr-12 pl-3'>
        {page ? (
          <>
            <Button
              className='text-muted-foreground pointer-coarse:min-h-11'
              onClick={onBack}
              ref={back}
              size='sm'
              variant='ghost'
            >
              <ChevronLeft aria-hidden='true' />
              Back
            </Button>
            <Button
              className='ml-auto text-muted-foreground pointer-coarse:min-h-11'
              onClick={onCopy}
              size='sm'
              variant='ghost'
            >
              Copy
            </Button>
          </>
        ) : (
          <RunPicker
            id={id}
            onPick={onPick}
            trace={trace}
            turn={turn}
            turns={turns}
          />
        )}
      </div>
      <div className={bodyClass} hidden={page !== undefined}>
        <StoryView
          onAll={() => open({})}
          onStep={onStep}
          status={statusOf(turns, turn, trace)}
          steps={steps}
          turn={turn}
        />
      </div>
      {pages.map((each, index) => {
        const action = actionOf(each);

        return (
          <div
            className={bodyClass}
            hidden={each !== page}
            key={`${index}:${each.step}`}
          >
            {action ? (
              <StepView
                action={action}
                onStep={onStep}
                steps={trace.steps}
                turns={turns}
              />
            ) : (
              <AllSteps onStep={onStep} title={steps} turn={turn} />
            )}
          </div>
        );
      })}
    </>
  );
}

export function TraceView({
  id,
  run,
  trace,
}: {
  id: number;
  run?: number;
  trace: Trace;
}) {
  const turns = useMemo(
    () =>
      traceTurns(trace.steps).filter(
        ({ actions, message }) =>
          message !== undefined || actions.some(({ model }) => model)
      ),
    [trace.steps]
  );

  const [picked, setPicked] = useState(() => {
    const [own] = run === undefined ? [] : runTurns(turns, run);

    return (own ?? openingTurn(turns, trace))?.key;
  });

  const turn = turns.find(({ key }) => key === picked) ?? turns.at(-1);

  if (!turn) {
    return <p className='p-6 text-muted-foreground'>Nothing has run yet.</p>;
  }

  return (
    <Run
      id={id}
      key={turn.key}
      onPick={setPicked}
      trace={trace}
      turn={turn}
      turns={turns}
    />
  );
}
