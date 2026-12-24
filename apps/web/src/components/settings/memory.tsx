import { SettingRow } from '@/components/settings/setting-row';
import { LoadError } from '@/components/shared/load-error';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { EmptyState } from '@/components/ui/empty-state';
import {
  Field,
  FieldError,
  FieldGroup,
  FieldLabel,
} from '@/components/ui/field';
import { IconButton } from '@/components/ui/icon-button';
import { ListRow, ListSkeleton } from '@/components/ui/list-row';
import { PageHeader } from '@/components/ui/page';
import { SectionHeading } from '@/components/ui/section-heading';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import {
  type MemoryState,
  addMemory,
  editMemory,
  memoryQueryOptions,
  removeMemory,
  updateMemory,
  useMemoryUpdate,
} from '@/lib/data/memory';
import { undoToast } from '@/lib/data/undo';
import { emptyCopy } from '@/lib/feel/voice';
import { conversationTitle } from '@lab/client/chats';
import { MEMORY_LENGTH } from '@lab/server/lengths';
import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { Plus, Trash2 } from 'lucide-react';
import { type SubmitEvent, useState } from 'react';

type SavedMemory = MemoryState['memories'][number];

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
  const [text, setText] = useState(
    editing.kind === 'edit' ? editing.memory.text : ''
  );

  const add = useMemoryUpdate(addMemory, true);
  const edit = useMemoryUpdate(editMemory, true);

  const save = editing.kind === 'edit' ? edit : add;

  const { action, title } = copy[editing.kind];

  const onSubmit = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();

    if (editing.kind === 'edit') {
      edit.mutate(
        { id: editing.memory.id, text: text.trim() },
        { onSuccess: onClose }
      );
    } else {
      add.mutate({ text: text.trim() }, { onSuccess: onClose });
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
          Lab keeps this in mind in every chat.
        </DialogDescription>
      </DialogHeader>
      <FieldGroup>
        <Field>
          <FieldLabel htmlFor='memory-text'>Memory</FieldLabel>
          <Textarea
            className='min-h-24'
            id='memory-text'
            maxLength={MEMORY_LENGTH}
            onChange={(event) => setText(event.target.value)}
            value={text}
          />
        </Field>
        {save.error && <FieldError>{save.error.message}</FieldError>}
      </FieldGroup>
      <DialogFooter>
        <Button onClick={onClose} type='button' variant='ghost'>
          Cancel
        </Button>
        <Button disabled={!text.trim() || save.isPending} type='submit'>
          {action}
        </Button>
      </DialogFooter>
    </form>
  );
}

function MemoryDialog({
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

function MemoryRow({
  memory: { chat, id, text },
  onEdit,
}: {
  memory: SavedMemory;
  onEdit: () => void;
}) {
  const remove = useMemoryUpdate(removeMemory);
  const restore = useMemoryUpdate(addMemory);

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
            disabled={remove.isPending}
            label={`Forget ${text}`}
            onClick={() =>
              remove.mutate(id, {
                onSuccess: () =>
                  undoToast('Memory forgotten.', () =>
                    restore.mutate({ chatId: chat?.id, text })
                  ),
              })
            }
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
        {chat && (
          <span className='truncate text-muted-foreground'>
            From{' '}
            <Link
              className='text-foreground underline-offset-4 hover:underline'
              params={{ id: chat.id }}
              to='/c/$id'
            >
              {conversationTitle(chat.title)}
            </Link>
          </span>
        )}
      </span>
    </ListRow>
  );
}

export function Memory() {
  const memory = useQuery(memoryQueryOptions);

  const [editing, setEditing] = useState<Editing>();

  const emptyState = emptyCopy('memory');

  const update = useMemoryUpdate((referenceChats: boolean) =>
    updateMemory({ referenceChats })
  );

  const add = (
    <Button onClick={() => setEditing({ kind: 'new' })} size='sm'>
      <Plus aria-hidden='true' />
      Add memory
    </Button>
  );

  return (
    <>
      <PageHeader
        actions={add}
        description='What Lab remembers across chats.'
        title='Memory'
      />
      {memory.isPending && <ListSkeleton />}
      {memory.isLoadingError && (
        <LoadError onRetry={() => memory.refetch()} subject='memory' />
      )}
      {memory.data && (
        <>
          <ul className='flex flex-col gap-0.5'>
            <SettingRow
              control={
                <Switch
                  checked={memory.data.referenceChats}
                  disabled={update.isPending}
                  id='reference-chats'
                  onCheckedChange={(checked) => update.mutate(checked)}
                />
              }
              description='Let Lab search and read your earlier chats when they would help.'
              htmlFor='reference-chats'
              label='Reference other chats'
            />
          </ul>
          <section className='flex flex-col gap-2'>
            <SectionHeading>Memories</SectionHeading>
            {memory.data.memories.length === 0 && (
              <EmptyState {...emptyState} />
            )}
            <ul className='flex flex-col gap-0.5'>
              {memory.data.memories.map((entry) => (
                <MemoryRow
                  key={entry.id}
                  memory={entry}
                  onEdit={() => setEditing({ kind: 'edit', memory: entry })}
                />
              ))}
            </ul>
          </section>
        </>
      )}
      <MemoryDialog editing={editing} onClose={() => setEditing(undefined)} />
    </>
  );
}
