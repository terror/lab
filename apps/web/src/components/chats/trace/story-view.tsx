import { Button } from '@/components/ui/button';
import { Dot } from '@/components/ui/dot';
import type { TraceTurn } from '@/lib/chat/trace';
import { cn } from '@/lib/utils';
import { ChevronRight } from 'lucide-react';
import { useState } from 'react';

import { type Line, type Note, type Status, storyOf, verdictOf } from './story';

export const rowClass =
  'h-auto min-h-9 w-full justify-start gap-2 rounded-control px-3 py-2 text-left font-normal focus-ring-inset active:not-aria-[haspopup]:translate-y-0 pointer-coarse:min-h-11';

function NoteRow({
  note: { name, red, text },
  onPress,
}: {
  note: Note;
  onPress: () => void;
}) {
  return (
    <Button
      className={cn(
        rowClass,
        'mb-1.5 min-h-0 py-0.5',
        red
          ? 'text-destructive hover:text-destructive'
          : 'text-muted-foreground hover:text-muted-foreground'
      )}
      onClick={onPress}
      variant='ghost'
    >
      {red && <Dot tone='failed' />}
      <span className='flex min-w-0'>
        {name && (
          <span className='mr-1 max-w-3/5 shrink-0 truncate'>{name}:</span>
        )}
        <span className='truncate'>{text}</span>
      </span>
    </Button>
  );
}

function LineRow({
  line: { lines, note, step, title },
  onStep,
}: {
  line: Line;
  onStep: (key: string) => void;
}) {
  const [open, setOpen] = useState(false);

  const press = (key: string | undefined) => () => {
    if (key === undefined) {
      setOpen(!open);
    } else {
      onStep(key);
    }
  };

  return (
    <li>
      <Button
        aria-expanded={step === undefined ? open : undefined}
        className={cn(
          rowClass,
          'group/line aria-expanded:bg-transparent aria-expanded:hover:bg-muted',
          note && 'mt-1.5 min-h-0 py-0.5'
        )}
        onClick={press(step)}
        variant='ghost'
      >
        <span className='min-w-0 flex-1 truncate'>{title}</span>
        <ChevronRight
          aria-hidden='true'
          className={cn(
            'text-muted-foreground opacity-0 transition group-hover/line:opacity-100 group-focus-visible/line:opacity-100',
            open && 'rotate-90'
          )}
        />
      </Button>
      {note && !(open && note.red) && (
        <NoteRow note={note} onPress={press(note.step)} />
      )}
      {open && (
        <ul className='pl-4'>
          {lines.map((each) => (
            <LineRow key={each.key} line={each} onStep={onStep} />
          ))}
        </ul>
      )}
    </li>
  );
}

export function StoryView({
  onAll,
  onStep,
  status,
  steps,
  turn,
}: {
  onAll: () => void;
  onStep: (key: string) => void;
  status: Status;
  steps: string;
  turn: TraceTurn;
}) {
  const { red, step, text } = verdictOf(turn, status);

  const lines = storyOf(turn, status);

  return (
    <>
      <h2
        className={cn(
          'mx-3 mb-4 text-lg/relaxed font-medium text-pretty',
          red && 'text-destructive'
        )}
      >
        {step === undefined ? (
          text
        ) : (
          <Button
            className='-mx-2 h-auto justify-start px-2 text-left text-lg/relaxed whitespace-normal text-destructive hover:text-destructive'
            onClick={() => onStep(step)}
            variant='ghost'
          >
            {text}
          </Button>
        )}
      </h2>
      {lines.length > 0 && (
        <ul>
          {lines.map((line) => (
            <LineRow key={line.key} line={line} onStep={onStep} />
          ))}
        </ul>
      )}
      <Button
        className='mt-2 px-3 text-muted-foreground pointer-coarse:min-h-11'
        onClick={onAll}
        size='sm'
        variant='ghost'
      >
        {steps}
      </Button>
    </>
  );
}
