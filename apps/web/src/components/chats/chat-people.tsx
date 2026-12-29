import { ConfirmDialog } from '@/components/shared/confirm-dialog';
import { PeopleForm, PersonName } from '@/components/shared/people-form';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { ListRow } from '@/components/ui/list-row';
import {
  conversationsQueryKey,
  useConversationSummary,
} from '@/lib/data/conversations';
import { usePresence } from '@/lib/data/presence';
import {
  type ChatPerson,
  leaveChat,
  useChatPeopleUpdate,
} from '@/lib/data/sharing';
import { notify } from '@/lib/feel/notify';
import { useCurrentPath } from '@/lib/location';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { useRef } from 'react';

const joining =
  'The people you choose can read and write in it. Lab answers when someone writes @Lab.';

const copy = {
  edit: {
    action: 'Save',
    description: joining,
    title: 'People in this chat',
  },
  new: {
    action: 'Continue',
    description: joining,
    title: 'New shared chat',
  },
  share: {
    action: 'Share',
    description:
      'The people you choose can read the whole chat, including what Lab looked up, and write in it. Lab answers when someone writes @Lab. You can’t make it private again.',
    title: 'Share this chat',
  },
};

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
        <PeopleForm
          copy={copy.new}
          initial={[]}
          onClose={onClose}
          onSubmit={(people) => {
            continued.current = true;
            onClose();
            onContinue?.();
            void navigate({ search: { people }, to: '/' });
          }}
        />
      </DialogContent>
    </Dialog>
  );
}

function UpdatePeople({
  id,
  initial,
  kind,
  onClose,
}: {
  id: number;
  initial: string[];
  kind: 'edit' | 'share';
  onClose: () => void;
}) {
  const update = useChatPeopleUpdate(id);

  return (
    <PeopleForm
      copy={copy[kind]}
      initial={initial}
      onClose={onClose}
      onSubmit={(people) => update.mutate(people, { onSuccess: onClose })}
      optional={kind === 'edit'}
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
  const presenceOf = usePresence();

  return (
    <div className='flex flex-col gap-6'>
      <DialogHeader>
        <DialogTitle>People in this chat</DialogTitle>
        <DialogDescription>
          Everyone here can read and write in it. Lab answers when someone
          writes @Lab.
        </DialogDescription>
      </DialogHeader>
      <ul className='-mx-3 flex max-h-80 flex-col gap-0.5 overflow-y-auto'>
        {[...(owner ? [owner] : []), ...people].map((person) => (
          <ListRow key={person.id} className='mx-0 hover:bg-transparent'>
            <PersonName person={person} presence={presenceOf(person.id)} />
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

function SharedPeople({ id, onClose }: { id: number; onClose: () => void }) {
  const summary = useConversationSummary(id);

  const shared = summary.data?.shared;

  if (!shared) {
    return undefined;
  }

  return summary.data?.owned ? (
    <UpdatePeople
      id={id}
      initial={shared.people.map((person) => person.id)}
      kind='edit'
      onClose={onClose}
    />
  ) : (
    <PeopleList onClose={onClose} owner={shared.owner} people={shared.people} />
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
  return (
    <Dialog onOpenChange={(next) => !next && onClose()} open={open}>
      <DialogContent className='sm:max-w-md'>
        <SharedPeople id={id} onClose={onClose} />
      </DialogContent>
    </Dialog>
  );
}

export function ShareChat({
  id,
  onClose,
  open,
}: {
  id: number;
  onClose: () => void;
  open: boolean;
}) {
  return (
    <Dialog onOpenChange={(next) => !next && onClose()} open={open}>
      <DialogContent className='sm:max-w-md'>
        <UpdatePeople id={id} initial={[]} kind='share' onClose={onClose} />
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
      notify('You left the chat.');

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
