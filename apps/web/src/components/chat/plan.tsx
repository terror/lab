import { Options } from '@/components/shared/options';
import { PlanCard, PlanMark, PlanText } from '@/components/shared/plan-card';
import { DropdownMenuItem } from '@/components/ui/dropdown-menu';
import { IconButton } from '@/components/ui/icon-button';
import { useToolConversation } from '@/lib/chat/tool-history';
import { composing } from '@/lib/composing';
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

function opened(edits: readonly Edit[], edit: Edit) {
  const same = ({ step }: Edit) => step.text === edit.step.text;

  return [edits.find(same) ?? edit, ...edits.filter((other) => !same(other))];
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
    if (composing(event)) {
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
      data-keeps-escape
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
      <PlanMark
        id={id}
        onToggle={
          editable
            ? () => onChange({ ...step, status: done ? 'pending' : 'done' })
            : undefined
        }
        status={step.status}
      />
      {editing ? (
        <StepText
          draft={draft}
          label={`Edit “${step.text}”`}
          onDone={onDone}
          text={step.text}
        />
      ) : (
        <PlanText {...step} id={id} />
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
  const [drafts, setDrafts] = useState<readonly string[]>([]);

  const [text = '', ...waiting] = drafts;

  const onSubmit = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();

    if (text.trim()) {
      onAdd(text.trim(), () => setDrafts((current) => [...current, text]));
      setDrafts(waiting);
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
        onChange={({ target: { value } }) =>
          setDrafts(value ? [value, ...waiting] : waiting)
        }
        placeholder='Add a step'
        value={text}
      />
    </form>
  );
}

type Change = {
  base: PlanStep[];
  onFailed?: () => void;
  steps: PlanStep[];
};

type Pending = { from: readonly PlanStep[]; steps: PlanStep[] };

export function Plan({
  editable,
  steps,
}: {
  editable: boolean;
  steps: readonly PlanStep[];
}) {
  const conversationId = useToolConversation();

  const [edits, setEdits] = useState<readonly Edit[]>([]);
  const [pending, setPending] = useState<Pending>();

  const [edit, ...waiting] = edits;

  if (edit && !editable) {
    setEdits([]);
  }

  const save = useMutation({
    mutationFn: ({ base, steps: next }: Change) =>
      editPlan(conversationId, { base, steps: next }),
    onError: (_, failed) => {
      setPending((current) =>
        current?.steps === failed.steps ? undefined : current
      );
      failed.onFailed?.();
    },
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

  const change = (next: PlanStep[], onFailed?: () => void) => {
    setPending({ from: steps, steps: next });
    save.mutate({ base: [...shown], onFailed, steps: next });
  };

  const rows = withEdited(shown, edit);

  const editing = edit && editedIndex(rows, edit);

  const finish = (index: number, step: PlanStep, text: string) => {
    setEdits(waiting);

    if (text && text !== step.text) {
      change(rows.with(index, { ...step, text }), () =>
        setEdits((current) => [...current, { index, step, text }])
      );
    }
  };

  const complete =
    shown.length > 0 && shown.every(({ status }) => status === 'done');

  const count = useRef<HTMLSpanElement>(null);

  useMoment('plan.complete', {
    anchor: count,
    subject: conversationId,
    when: complete,
  });

  const stepKeys = keys(rows);

  return (
    <PlanCard count={count} steps={shown}>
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
            onEdit={() =>
              setEdits((current) =>
                opened(current, { index, step, text: step.text })
              )
            }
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
    </PlanCard>
  );
}
