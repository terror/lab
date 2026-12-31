import { DialogForm } from '@/components/shared/dialog-form';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { Field, FieldGroup, FieldLabel } from '@/components/ui/field';
import { Textarea } from '@/components/ui/textarea';
import {
  type SavedMemory,
  addMemory,
  editMemory,
  useForgetMemory,
  useMemoryUpdate,
} from '@/lib/data/memory';
import { useOneAtATime } from '@/lib/data/mutations';
import { useFormDraft } from '@/lib/form-draft';
import { conversationTitle } from '@lab/protocol/chats';
import { MEMORY_DETAILS_LENGTH, MEMORY_LENGTH } from '@lab/protocol/lengths';
import { Link } from '@tanstack/react-router';
import { useRef } from 'react';
import { z } from 'zod';

const draftSchema = z
  .object({ details: z.string(), text: z.string() })
  .optional();

const blank = { details: '', text: '' };

export type Editing =
  | { kind: 'edit'; memory: SavedMemory; next?: HTMLElement | null }
  | { kind: 'new' };

const copy = {
  edit: { action: 'Save', title: 'Edit memory' },
  new: { action: 'Add', title: 'Add memory' },
};

const placeClass = 'text-foreground underline-offset-4 hover:underline';

function MemoryPlaces({
  chat,
  project,
}: Pick<SavedMemory, 'chat' | 'project'>) {
  if (!chat && !project) {
    return null;
  }

  return (
    <p className='wrap-anywhere text-muted-foreground'>
      {project && (
        <>
          Only in{' '}
          <Link
            className={placeClass}
            params={{ projectId: project.id }}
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
    </p>
  );
}

function MemoryForm({
  editing,
  onAdded,
  onClose,
  onForgotten,
}: {
  editing: Editing;
  onAdded?: () => void;
  onClose: () => void;
  onForgotten: () => void;
}) {
  const { discard, setValue, settle, value } = useFormDraft(
    `memory:${editing.kind === 'edit' ? editing.memory.id : 'new'}`,
    draftSchema,
    editing.kind === 'edit'
      ? { details: editing.memory.details ?? '', text: editing.memory.text }
      : blank,
    editing.kind === 'edit'
  );

  const { details, text } = value;

  const save = useOneAtATime(
    useMemoryUpdate((memory: typeof blank) => {
      const json = { details: memory.details.trim(), text: memory.text.trim() };

      return editing.kind === 'edit'
        ? editMemory({ ...json, id: editing.memory.id })
        : addMemory(json);
    }, settle)
  );

  const forget = useForgetMemory();

  const { action, title } = copy[editing.kind];

  const memory = editing.kind === 'edit' ? editing.memory : undefined;

  const project = memory?.project;

  const onCancel = () => {
    discard();
    onClose();
  };

  const onForget = (forgotten: SavedMemory) => {
    discard();
    forget.mutate(forgotten);
    onForgotten();
  };

  const onSubmit = () => {
    save.mutate(value, {
      onSuccess: () => {
        if (!memory) {
          onAdded?.();
        }

        onClose();
      },
    });
  };

  return (
    <DialogForm
      action={action}
      aside={
        memory && (
          <Button
            onClick={() => onForget(memory)}
            type='button'
            variant='quiet'
          >
            Forget
          </Button>
        )
      }
      description={
        project
          ? `Lab keeps this in mind in every chat in ${project.name}.`
          : 'Lab keeps this in mind in every chat.'
      }
      label={title}
      onCancel={onCancel}
      onSubmit={onSubmit}
      ready={Boolean(text.trim()) && !save.isPending}
      title={title}
    >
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
        {memory && <MemoryPlaces {...memory} />}
      </FieldGroup>
    </DialogForm>
  );
}

export function MemoryDialog({
  editing,
  onAdded,
  onClose,
}: {
  editing: Editing | undefined;
  onAdded?: () => void;
  onClose: () => void;
}) {
  const landing = useRef<HTMLElement>(null);

  return (
    <Dialog onOpenChange={onClose} open={!!editing}>
      <DialogContent
        className='sm:max-w-md'
        onCloseAutoFocus={(event) => {
          if (landing.current?.isConnected) {
            event.preventDefault();
            landing.current.focus();
          }

          landing.current = null;
        }}
      >
        {editing && (
          <MemoryForm
            editing={editing}
            onAdded={onAdded}
            onClose={onClose}
            onForgotten={() => {
              landing.current =
                (editing.kind === 'edit' && editing.next) || null;
              onClose();
            }}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}
