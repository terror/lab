import { Options } from '@/components/shared/options';
import { Card } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Dot } from '@/components/ui/dot';
import { DropdownMenuItem } from '@/components/ui/dropdown-menu';
import { IconButton } from '@/components/ui/icon-button';
import { ProgressCount } from '@/components/ui/progress-count';
import { ToolConversation } from '@/lib/chat/tool-history';
import { editPlan } from '@/lib/data/chat-requests';
import { useMoment } from '@/lib/feel/moment';
import { useMediaQuery } from '@/lib/media';
import { cn } from '@/lib/utils';
import { PLAN_LIMIT, type PlanStep, STEP_LENGTH } from '@lab/protocol/plan';
import { useMutation } from '@tanstack/react-query';
import { ArrowDown, ArrowUp, Pencil, Plus, X } from 'lucide-react';
import {
  type KeyboardEvent,
  type SubmitEvent,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
} from 'react';

const field =
  'h-7 min-w-0 flex-1 rounded-control bg-transparent px-1.5 text-sm placeholder:text-muted-foreground';

function keys(steps: readonly PlanStep[]) {
  const seen = new Map<string, number>();

  return steps.map(({ text }) => {
    const count = seen.get(text) ?? 0;

    seen.set(text, count + 1);

    return `${count}:${text}`;
  });
}

function swapped(steps: readonly PlanStep[], index: number, other: number) {
  const step = steps[index];
  const neighbor = steps[other];

  if (!step || !neighbor) {
    return [...steps];
  }

  return steps.with(index, neighbor).with(other, step);
}

type Edit = { index: number; step: PlanStep; text: string };

function withEdited(steps: readonly PlanStep[], edit: Edit | undefined) {
  return !edit || steps.some(({ text }) => text === edit.step.text)
    ? steps
    : steps.toSpliced(edit.index, 0, edit.step);
}

function editedIndex(steps: readonly PlanStep[], { index, step }: Edit) {
  return steps[index]?.text === step.text
    ? index
    : steps.findIndex(({ text }) => text === step.text);
}

function StepText({
  draft,
  label,
  onDone,
  text,
}: {
  draft: string;
  label: string;
  onDone: (text: string) => void;
  text: string;
}) {
  const input = useRef<HTMLInputElement>(null);

  const [resumed] = useState(draft !== text);

  useEffect(() => {
    if (!resumed) {
      input.current?.focus();
      input.current?.select();
    }
  }, [resumed]);

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.nativeEvent.isComposing) {
      return;
    }

    if (event.key === 'Escape') {
      event.currentTarget.value = text;
    }

    if (event.key === 'Enter' || event.key === 'Escape') {
      event.preventDefault();
      event.currentTarget.blur();
    }
  };

  return (
    <input
      aria-label={label}
      className={cn(field, '-ml-1.5')}
      defaultValue={draft}
      maxLength={STEP_LENGTH}
      onBlur={(event) => onDone(event.currentTarget.value.trim())}
      onKeyDown={onKeyDown}
      ref={input}
    />
  );
}

function StepActions({
  first,
  last,
  onEdit,
  onMove,
  onRemove,
  text,
}: {
  first: boolean;
  last: boolean;
  onEdit: () => void;
  onMove: (offset: number) => void;
  onRemove: () => void;
  text: string;
}) {
  const touch = useMediaQuery('(pointer: coarse)');

  if (touch) {
    return (
      <Options name={`“${text}”`}>
        <DropdownMenuItem onSelect={onEdit}>
          <Pencil aria-hidden='true' />
          Edit
        </DropdownMenuItem>
        <DropdownMenuItem disabled={first} onSelect={() => onMove(-1)}>
          <ArrowUp aria-hidden='true' />
          Move up
        </DropdownMenuItem>
        <DropdownMenuItem disabled={last} onSelect={() => onMove(1)}>
          <ArrowDown aria-hidden='true' />
          Move down
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={onRemove}>
          <X aria-hidden='true' />
          Remove
        </DropdownMenuItem>
      </Options>
    );
  }

  return (
    <div className='flex shrink-0 items-center hover-reveal group-focus-within/step:opacity-100 group-hover/step:opacity-100'>
      <IconButton
        label={`Edit “${text}”`}
        onClick={onEdit}
        size='icon-xs'
        tip='Edit'
      >
        <Pencil aria-hidden='true' />
      </IconButton>
      <IconButton
        disabled={first}
        label={`Move “${text}” up`}
        onClick={() => onMove(-1)}
        size='icon-xs'
        tip='Move up'
      >
        <ArrowUp aria-hidden='true' />
      </IconButton>
      <IconButton
        disabled={last}
        label={`Move “${text}” down`}
        onClick={() => onMove(1)}
        size='icon-xs'
        tip='Move down'
      >
        <ArrowDown aria-hidden='true' />
      </IconButton>
      <IconButton
        label={`Remove “${text}”`}
        onClick={onRemove}
        size='icon-xs'
        tip='Remove'
      >
        <X aria-hidden='true' />
      </IconButton>
    </div>
  );
}

function Step({
  draft,
  editable,
  first,
  last,
  onChange,
  onDone,
  onEdit,
  onMove,
  onRemove,
  step,
}: {
  draft: string | undefined;
  editable: boolean;
  first: boolean;
  last: boolean;
  onChange: (step: PlanStep) => void;
  onDone: (text: string) => void;
  onEdit: () => void;
  onMove: (offset: number) => void;
  onRemove: () => void;
  step: PlanStep;
}) {
  const id = useId();

  const editing = draft !== undefined;

  const done = step.status === 'done';

  return (
    <li className='group/step flex min-h-8 items-center gap-2.5 py-1.5 text-sm pointer-coarse:min-h-11'>
      <span className='relative flex'>
        <Checkbox
          checked={done}
          className='disabled:cursor-default disabled:opacity-100'
          disabled={!editable}
          id={id}
          onCheckedChange={() =>
            onChange({ ...step, status: done ? 'pending' : 'done' })
          }
        />
        {step.status === 'active' && (
          <Dot
            className='pointer-events-none absolute inset-0 m-auto size-1.25'
            tone='live'
          />
        )}
      </span>
      {editing ? (
        <StepText
          draft={draft}
          label={`Edit “${step.text}”`}
          onDone={onDone}
          text={step.text}
        />
      ) : (
        <label
          className={cn(
            'min-w-0 flex-1 wrap-break-word',
            done && 'text-muted-foreground'
          )}
          htmlFor={id}
        >
          <span className='strike-sweep' data-done={done || undefined}>
            {step.text}
          </span>
          {step.status === 'active' && (
            <span className='sr-only'> (in progress)</span>
          )}
        </label>
      )}
      {editable && !editing && (
        <StepActions
          first={first}
          last={last}
          onEdit={onEdit}
          onMove={onMove}
          onRemove={onRemove}
          text={step.text}
        />
      )}
    </li>
  );
}

function AddStep({
  onAdd,
}: {
  onAdd: (text: string, onFailed: () => void) => void;
}) {
  const [text, setText] = useState('');

  const onSubmit = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();

    if (text.trim()) {
      onAdd(text.trim(), () => setText((current) => current || text));
      setText('');
    }
  };

  return (
    <form className='flex min-h-8 items-center gap-2.5' onSubmit={onSubmit}>
      <Plus
        aria-hidden='true'
        className='size-4 shrink-0 text-muted-foreground'
      />
      <input
        aria-label='Add a step'
        autoComplete='off'
        className={cn(field, '-ml-1.5')}
        data-1p-ignore
        maxLength={STEP_LENGTH}
        onChange={(event) => setText(event.target.value)}
        placeholder='Add a step'
        value={text}
      />
    </form>
  );
}

type Pending = { from: readonly PlanStep[]; steps: PlanStep[] };

type PlanProps = { editable: boolean; steps: readonly PlanStep[] };

export function Plan(props: PlanProps) {
  const conversationId = useContext(ToolConversation);

  return conversationId === undefined ? null : (
    <ChatPlan {...props} conversationId={conversationId} />
  );
}

function ChatPlan({
  conversationId,
  editable,
  steps,
}: PlanProps & { conversationId: number }) {
  const [edit, setEdit] = useState<Edit>();
  const [pending, setPending] = useState<Pending>();

  if (edit && !editable) {
    setEdit(undefined);
  }

  const save = useMutation({
    mutationFn: (next: { base: PlanStep[]; steps: PlanStep[] }) =>
      editPlan(conversationId, next),
    onError: (_, failed) =>
      setPending((current) =>
        current?.steps === failed.steps ? undefined : current
      ),
    onSuccess: (_, saved) =>
      setPending((current) =>
        current?.steps === saved.steps
          ? { from: steps, steps: saved.steps }
          : current
      ),
    scope: { id: `plan:${conversationId}` },
  });

  const shown =
    pending && (save.isPending || pending.from === steps)
      ? pending.steps
      : steps;

  const change = (next: PlanStep[], onError?: () => void) => {
    setPending({ from: steps, steps: next });
    save.mutate({ base: [...shown], steps: next }, { onError });
  };

  const rows = withEdited(shown, edit);

  const editing = edit && editedIndex(rows, edit);

  const finish = (index: number, step: PlanStep, text: string) => {
    setEdit(undefined);

    if (text && text !== step.text) {
      change(rows.with(index, { ...step, text }), () =>
        setEdit((current) => current ?? { index, step, text })
      );
    }
  };

  const heading = useId();

  const done = shown.filter(({ status }) => status === 'done').length;

  const complete = shown.length > 0 && done === shown.length;

  const count = useRef<HTMLSpanElement>(null);

  useMoment('plan.complete', {
    anchor: count,
    subject: conversationId,
    when: complete,
  });

  const stepKeys = keys(rows);

  return (
    <section aria-labelledby={heading}>
      <Card className='gap-1 py-3.5' variant='inset'>
        <div className='flex items-baseline justify-between gap-3'>
          <h3 className='text-sm font-medium' id={heading}>
            Plan
          </h3>
          <ProgressCount done={done} ref={count} total={shown.length} />
        </div>
        <ol className='flex flex-col'>
          {rows.map((step, index) => (
            <Step
              key={stepKeys[index]}
              draft={index === editing ? edit?.text : undefined}
              editable={editable}
              first={index === 0}
              last={index === rows.length - 1}
              onChange={(next) => change(rows.with(index, next))}
              onDone={(text) => finish(index, step, text)}
              onEdit={() => setEdit({ index, step, text: step.text })}
              onMove={(offset) => change(swapped(rows, index, index + offset))}
              onRemove={() => change(rows.toSpliced(index, 1))}
              step={step}
            />
          ))}
        </ol>
        {editable && shown.length < PLAN_LIMIT && (
          <AddStep
            onAdd={(text, onFailed) =>
              change([...shown, { status: 'pending', text }], onFailed)
            }
          />
        )}
      </Card>
    </section>
  );
}
