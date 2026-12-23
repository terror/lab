import { ConfirmDialog } from '@/components/shared/confirm-dialog';
import { LoadError } from '@/components/shared/load-error';
import { UserAvatar } from '@/components/sidebar/account-menu';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { FieldError } from '@/components/ui/field';
import { ListRow, ListSkeleton } from '@/components/ui/list-row';
import {
  conversationsQueryKey,
  useConversationSummary,
} from '@/lib/data/conversations';
import {
  type ChatPerson,
  leaveChat,
  useChatPeopleUpdate,
  useWorkspacePeople,
} from '@/lib/data/sharing';
import { useCurrentPath } from '@/lib/location';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { type SubmitEvent, useId, useRef, useState } from 'react';
import { toast } from 'sonner';

function PersonOption({
  checked,
  onChange,
  person,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  person: ChatPerson;
}) {
  const id = useId();

  return (
    <ListRow asChild className='mx-0'>
      <label htmlFor={id}>
        <UserAvatar user={person} />
        <span className='min-w-0 flex-1 truncate font-medium'>
          {person.name}
        </span>
        <Checkbox
          aria-label={person.name}
          checked={checked}
          id={id}
          onCheckedChange={(value) => onChange(value === true)}
        />
      </label>
    </ListRow>
  );
}

const copy = {
  edit: { action: 'Save', title: 'People in this chat' },
  new: { action: 'Continue', title: 'New shared chat' },
};

function PeopleForm({
  error,
  initial,
  kind,
  onClose,
  onSubmit,
  pending = false,
}: {
  error?: string;
  initial: string[];
  kind: keyof typeof copy;
  onClose: () => void;
  onSubmit: (people: string[]) => void;
  pending?: boolean;
}) {
  const people = useWorkspacePeople();

  const [chosen, setChosen] = useState(initial);

  const { action, title } = copy[kind];

  const submit = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    onSubmit(chosen);
  };

  return (
    <form aria-label={title} className='flex flex-col gap-6' onSubmit={submit}>
      <DialogHeader>
        <DialogTitle>{title}</DialogTitle>
        <DialogDescription>
          The people you choose can read all of it as it happens. Only you can
          write.
        </DialogDescription>
      </DialogHeader>
      {people.isPending && <ListSkeleton />}
      {people.isLoadingError && (
        <LoadError onRetry={() => people.refetch()} subject='people' />
      )}
      {people.data && (
        <ul className='-mx-3 flex max-h-80 flex-col gap-0.5 overflow-y-auto'>
          {people.data.people.map((person) => (
            <PersonOption
              key={person.id}
              checked={chosen.includes(person.id)}
              onChange={(checked) =>
                setChosen(
                  checked
                    ? [...chosen, person.id]
                    : chosen.filter((id) => id !== person.id)
                )
              }
              person={person}
            />
          ))}
        </ul>
      )}
      {error && <FieldError>{error}</FieldError>}
      <DialogFooter>
        <Button onClick={onClose} type='button' variant='ghost'>
          Cancel
        </Button>
        <Button
          disabled={pending || (kind === 'new' && chosen.length === 0)}
          type='submit'
        >
          {action}
        </Button>
      </DialogFooter>
    </form>
  );
}

export function NewSharedChat({
  onClose,
  onContinue,
  open,
}: {
  onClose: () => void;
  onContinue?: () => void;
  open: boolean;
}) {
  const navigate = useNavigate();
  const continued = useRef(false);

  return (
    <Dialog onOpenChange={(next) => !next && onClose()} open={open}>
      <DialogContent
        className='sm:max-w-md'
        onCloseAutoFocus={(event) => {
          if (continued.current) {
            event.preventDefault();
          }

          continued.current = false;
        }}
      >
        {open && (
          <PeopleForm
            initial={[]}
            kind='new'
            onClose={onClose}
            onSubmit={(people) => {
              continued.current = true;
              onClose();
              onContinue?.();
              void navigate({ search: { people }, to: '/' });
            }}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

function EditPeople({
  id,
  initial,
  onClose,
}: {
  id: number;
  initial: string[];
  onClose: () => void;
}) {
  const update = useChatPeopleUpdate(id);

  return (
    <PeopleForm
      error={update.error?.message}
      initial={initial}
      kind='edit'
      onClose={onClose}
      onSubmit={(people) => update.mutate(people, { onSuccess: onClose })}
      pending={update.isPending}
    />
  );
}

function PeopleList({
  onClose,
  owner,
  people,
}: {
  onClose: () => void;
  owner: ChatPerson | null;
  people: ChatPerson[];
}) {
  return (
    <div className='flex flex-col gap-6'>
      <DialogHeader>
        <DialogTitle>People in this chat</DialogTitle>
        <DialogDescription>
          Everyone here can read all of it as it happens.
        </DialogDescription>
      </DialogHeader>
      <ul className='-mx-3 flex max-h-80 flex-col gap-0.5 overflow-y-auto'>
        {[...(owner ? [owner] : []), ...people].map((person) => (
          <ListRow key={person.id} className='mx-0 hover:bg-transparent'>
            <UserAvatar user={person} />
            <span className='min-w-0 flex-1 truncate font-medium'>
              {person.name}
            </span>
            {person.id === owner?.id && (
              <span className='shrink-0 text-muted-foreground'>
                Started this chat
              </span>
            )}
          </ListRow>
        ))}
      </ul>
      <DialogFooter>
        <Button onClick={onClose} type='button' variant='ghost'>
          Close
        </Button>
      </DialogFooter>
    </div>
  );
}

export function ChatPeople({
  id,
  onClose,
  open,
}: {
  id: number;
  onClose: () => void;
  open: boolean;
}) {
  const summary = useConversationSummary(open ? id : undefined);

  const shared = summary.data?.shared;

  return (
    <Dialog onOpenChange={(next) => !next && onClose()} open={open}>
      <DialogContent className='sm:max-w-md'>
        {shared && summary.data?.owned && (
          <EditPeople
            id={id}
            initial={shared.people.map((person) => person.id)}
            onClose={onClose}
          />
        )}
        {shared && !summary.data?.owned && (
          <PeopleList
            onClose={onClose}
            owner={shared.owner}
            people={shared.people}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

export function LeaveChat({
  id,
  onClose,
  open,
}: {
  id: number;
  onClose: () => void;
  open: boolean;
}) {
  const navigate = useNavigate();
  const currentPath = useCurrentPath();
  const queryClient = useQueryClient();

  const leave = useMutation({
    mutationFn: () => leaveChat(id),
    onSuccess: async () => {
      toast('You left the chat.');

      if (currentPath() === `/c/${id}`) {
        await navigate({ to: '/' });
      }

      await queryClient.invalidateQueries({ queryKey: conversationsQueryKey });
    },
  });

  return (
    <ConfirmDialog
      action='Leave chat'
      description='You won’t see it anymore. The person who started it can add you back.'
      onConfirm={() => leave.mutate()}
      onOpenChange={(next) => !next && onClose()}
      open={open}
      title='Leave this chat?'
    />
  );
}
