import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  Field,
  FieldError,
  FieldGroup,
  FieldLabel,
} from '@/components/ui/field';
import { IconButton } from '@/components/ui/icon-button';
import { ListRow } from '@/components/ui/list-row';
import { Textarea } from '@/components/ui/textarea';
import {
  type SavedMemory,
  addMemory,
  editMemory,
  useForgetMemory,
  useMemoryUpdate,
} from '@/lib/data/memory';
import { useFormDraft } from '@/lib/form-draft';
import { conversationTitle } from '@lab/client/chats';
import { assertNever } from '@lab/server/assert';
import { MEMORY_DETAILS_LENGTH, MEMORY_LENGTH } from '@lab/server/lengths';
import { Link } from '@tanstack/react-router';
import { Trash2 } from 'lucide-react';
import { type SubmitEvent, useState } from 'react';
import { z } from 'zod';

const draftSchema = z
  .object({ details: z.string(), text: z.string() })
  .optional();

const blank = { details: '', text: '' };

type Editing = { kind: 'edit'; memory: SavedMemory } | { kind: 'new' };

const copy = {
  edit: { action: 'Save', title: 'Edit memory' },
  new: { action: 'Add', title: 'Add memory' },
};

function MemoryForm({
  editing,
  onClose,
}: {
  editing: Editing;
  onClose: () => void;
}) {
  const { discard, setValue, settle, value } = useFormDraft(
    `memory:${editing.kind === 'edit' ? editing.memory.id : 'new'}`,
    draftSchema,
    editing.kind === 'edit'
      ? { details: editing.memory.details ?? '', text: editing.memory.text }
      : blank
  );

  const { details, text } = value;

  const add = useMemoryUpdate(addMemory, true);
  const edit = useMemoryUpdate(editMemory, true);

  const save = editing.kind === 'edit' ? edit : add;

  const { action, title } = copy[editing.kind];

  const project = editing.kind === 'edit' ? editing.memory.project : null;

  const onSuccess = () => {
    settle(value);
    onClose();
  };

  const onCancel = () => {
    discard();
    onClose();
  };

  const onSubmit = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();

    switch (editing.kind) {
      case 'edit':
        edit.mutate(
          { details: details.trim(), id: editing.memory.id, text: text.trim() },
          { onSuccess }
        );
        break;
      case 'new':
        add.mutate(
          { details: details.trim(), text: text.trim() },
          { onSuccess }
        );
        break;
      default:
        assertNever(editing);
    }
  };

  return (
    <form
      aria-label={title}
      className='flex flex-col gap-6'
      onSubmit={onSubmit}
    >
      <DialogHeader>
        <DialogTitle>{title}</DialogTitle>
        <DialogDescription>
          {project
            ? `Lab keeps this in mind in every chat in ${project.name}.`
            : 'Lab keeps this in mind in every chat.'}
        </DialogDescription>
      </DialogHeader>
      <FieldGroup>
        <Field>
          <FieldLabel htmlFor='memory-text'>Memory</FieldLabel>
          <Textarea
            className='min-h-24'
            id='memory-text'
            maxLength={MEMORY_LENGTH}
            onChange={(event) =>
              setValue({ details, text: event.target.value })
            }
            value={text}
          />
        </Field>
        <Field>
          <FieldLabel htmlFor='memory-details'>Details</FieldLabel>
          <Textarea
            className='max-h-80 min-h-24'
            id='memory-details'
            maxLength={MEMORY_DETAILS_LENGTH}
            onChange={(event) =>
              setValue({ details: event.target.value, text })
            }
            placeholder='Longer notes Lab opens only when they help.'
            value={details}
          />
        </Field>
        {save.error && <FieldError>{save.error.message}</FieldError>}
      </FieldGroup>
      <DialogFooter>
        <Button onClick={onCancel} type='button' variant='ghost'>
          Cancel
        </Button>
        <Button disabled={!text.trim() || save.isPending} type='submit'>
          {action}
        </Button>
      </DialogFooter>
    </form>
  );
}

export function MemoryDialog({
  editing,
  onClose,
}: {
  editing: Editing | undefined;
  onClose: () => void;
}) {
  return (
    <Dialog onOpenChange={(open) => !open && onClose()} open={!!editing}>
      <DialogContent className='sm:max-w-md'>
        {editing && <MemoryForm editing={editing} onClose={onClose} />}
      </DialogContent>
    </Dialog>
  );
}

const placeClass = 'text-foreground underline-offset-4 hover:underline';

function MemoryPlaces({
  chat,
  project,
}: Pick<SavedMemory, 'chat' | 'project'>) {
  if (!chat && !project) {
    return null;
  }

  return (
    <span className='truncate text-muted-foreground'>
      {project && (
        <>
          Only in{' '}
          <Link
            className={placeClass}
            params={{ projectId: String(project.id) }}
            to='/projects/$projectId'
          >
            {project.name}
          </Link>
        </>
      )}
      {chat && project && ' · '}
      {chat && (
        <>
          From{' '}
          <Link className={placeClass} params={{ id: chat.id }} to='/c/$id'>
            {conversationTitle(chat.title)}
          </Link>
        </>
      )}
    </span>
  );
}

function MemoryRow({
  inProject,
  memory,
  onEdit,
}: {
  inProject: boolean;
  memory: SavedMemory;
  onEdit: () => void;
}) {
  const { chat, details, project, stale, text } = memory;

  const forget = useForgetMemory();

  return (
    <ListRow
      actions={
        <>
          <Button
            aria-label={`Edit ${text}`}
            onClick={onEdit}
            size='sm'
            variant='quiet'
          >
            Edit
          </Button>
          <IconButton
            disabled={forget.isPending}
            label={`Forget ${text}`}
            onClick={() => forget.mutate(memory)}
            size='icon-sm'
            tip='Forget'
          >
            <Trash2 aria-hidden='true' />
          </IconButton>
        </>
      }
    >
      <span className='flex min-w-0 flex-1 flex-col'>
        <span>{text}</span>
        {details && (
          <span className='truncate text-muted-foreground'>{details}</span>
        )}
        {stale && (
          <span className='text-muted-foreground'>May be out of date</span>
        )}
        <MemoryPlaces chat={chat} project={inProject ? null : project} />
      </span>
    </ListRow>
  );
}

export function MemoryList({
  inProject = false,
  memories,
}: {
  inProject?: boolean;
  memories: readonly SavedMemory[];
}) {
  const [editing, setEditing] = useState<Editing>();

  return (
    <>
      <ul className='flex flex-col gap-0.5'>
        {memories.map((memory) => (
          <MemoryRow
            key={memory.id}
            inProject={inProject}
            memory={memory}
            onEdit={() => setEditing({ kind: 'edit', memory })}
          />
        ))}
      </ul>
      <MemoryDialog editing={editing} onClose={() => setEditing(undefined)} />
    </>
  );
}
