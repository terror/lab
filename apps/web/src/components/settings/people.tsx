import { ConfirmDialog } from '@/components/shared/confirm-dialog';
import { LoadError } from '@/components/shared/load-error';
import { UserAvatar } from '@/components/sidebar/account-menu';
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
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  Field,
  FieldDescription,
  FieldError,
  FieldLabel,
} from '@/components/ui/field';
import { IconButton } from '@/components/ui/icon-button';
import { Input } from '@/components/ui/input';
import { ListRow, ListSkeleton } from '@/components/ui/list-row';
import { SectionHeading } from '@/components/ui/section-heading';
import {
  type Invite,
  type Person,
  type RemovedPerson,
  cancelInvite,
  deletePerson,
  invitePerson,
  peopleQueryOptions,
  setLimit,
  setRemoved,
  setSuspended,
  usePeopleUpdate,
} from '@/lib/data/people';
import { undoToast } from '@/lib/data/undo';
import { budgetLevel } from '@/lib/data/usage';
import { formatSpend, shortDate } from '@/lib/format';
import { cn } from '@/lib/utils';
import { EMAIL_LENGTH, REMOVAL_DAYS } from '@lab/server/lengths';
import { useQuery } from '@tanstack/react-query';
import { Ellipsis, Plus } from 'lucide-react';
import { type ReactNode, type SubmitEvent, useState } from 'react';
import { toast } from 'sonner';

function InviteForm({ onClose }: { onClose: () => void }) {
  const [email, setEmail] = useState('');

  const add = usePeopleUpdate(invitePerson, true);

  const onSubmit = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    add.mutate(email.trim(), {
      onSuccess: (_, invited) => {
        toast(`${invited} can now sign in.`, {
          action: {
            label: 'Copy link',
            onClick: () =>
              void navigator.clipboard
                .writeText(window.location.origin)
                .then(() => toast('Link copied.')),
          },
        });
        onClose();
      },
    });
  };

  return (
    <form
      aria-label='Invite person'
      className='flex flex-col gap-6'
      onSubmit={onSubmit}
    >
      <DialogHeader>
        <DialogTitle>Invite person</DialogTitle>
        <DialogDescription>
          They get their own chats and memory, and use your providers.
        </DialogDescription>
      </DialogHeader>
      <Field>
        <FieldLabel htmlFor='invite-email'>Email</FieldLabel>
        <Input
          autoComplete='off'
          data-1p-ignore
          id='invite-email'
          maxLength={EMAIL_LENGTH}
          onChange={(event) => setEmail(event.target.value)}
          type='email'
          value={email}
        />
        <FieldDescription>
          The Google account they’ll sign in with.
        </FieldDescription>
        {add.error && <FieldError>{add.error.message}</FieldError>}
      </Field>
      <DialogFooter>
        <Button onClick={onClose} type='button' variant='ghost'>
          Cancel
        </Button>
        <Button disabled={!email.trim() || add.isPending} type='submit'>
          Invite
        </Button>
      </DialogFooter>
    </form>
  );
}

function Options({ children, name }: { children: ReactNode; name: string }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <IconButton label={`Options for ${name}`} size='icon-sm' tip='Options'>
          <Ellipsis aria-hidden='true' />
        </IconButton>
      </DropdownMenuTrigger>
      <DropdownMenuContent align='end'>{children}</DropdownMenuContent>
    </DropdownMenu>
  );
}

function LimitForm({
  onClose,
  person: { id, limit: saved, name },
}: {
  onClose: () => void;
  person: Person;
}) {
  const [value, setValue] = useState(saved?.toString() ?? '');

  const save = usePeopleUpdate(setLimit, true);

  const limit = Number(value);

  const onSubmit = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    save.mutate({ id, limit }, { onSuccess: onClose });
  };

  return (
    <form
      aria-label='Change limit'
      className='flex flex-col gap-6'
      onSubmit={onSubmit}
    >
      <DialogHeader>
        <DialogTitle>Change limit</DialogTitle>
        <DialogDescription>
          When {name} reaches it, Lab stops answering them until next month.
        </DialogDescription>
      </DialogHeader>
      <Field>
        <FieldLabel htmlFor='person-limit'>
          Monthly limit in US dollars
        </FieldLabel>
        <Input
          id='person-limit'
          inputMode='decimal'
          min='0.01'
          onChange={(event) => setValue(event.target.value)}
          step='0.01'
          type='number'
          value={value}
        />
        {save.error && <FieldError>{save.error.message}</FieldError>}
      </Field>
      <DialogFooter>
        <Button onClick={onClose} type='button' variant='ghost'>
          Cancel
        </Button>
        <Button disabled={!(limit > 0) || save.isPending} type='submit'>
          Save
        </Button>
      </DialogFooter>
    </form>
  );
}

function Spending({ limit, spent }: Pick<Person, 'limit' | 'spent'>) {
  return (
    <span className='shrink-0 text-muted-foreground tabular-nums'>
      <span
        className={cn(
          'text-foreground',
          budgetLevel({ limit, spent }) === 'over' && 'text-destructive'
        )}
      >
        {formatSpend(spent)}
      </span>
      {limit !== null && ` of ${formatSpend(limit)}`}
    </span>
  );
}

function standing({ admin, suspended }: Person) {
  if (admin) {
    return 'Admin · ';
  }

  return suspended ? 'Suspended · ' : '';
}

function PersonRow({ person }: { person: Person }) {
  const { admin, email, id, limit, name, spent, suspended } = person;

  const update = usePeopleUpdate(setSuspended);
  const remove = usePeopleUpdate(setRemoved);

  const [confirming, setConfirming] = useState(false);
  const [limiting, setLimiting] = useState(false);
  const [removing, setRemoving] = useState(false);

  return (
    <>
      <ListRow
        actions={
          !admin && (
            <Options name={name}>
              <DropdownMenuItem onSelect={() => setLimiting(true)}>
                Change limit
              </DropdownMenuItem>
              {suspended ? (
                <DropdownMenuItem
                  disabled={update.isPending}
                  onSelect={() => update.mutate({ id, suspended: false })}
                >
                  Restore access
                </DropdownMenuItem>
              ) : (
                <DropdownMenuItem
                  disabled={update.isPending}
                  onSelect={() => setConfirming(true)}
                  variant='destructive'
                >
                  Suspend
                </DropdownMenuItem>
              )}
              <DropdownMenuItem
                disabled={remove.isPending}
                onSelect={() => setRemoving(true)}
                variant='destructive'
              >
                Remove
              </DropdownMenuItem>
            </Options>
          )
        }
        className={cn(admin && 'pr-8.5 hover:bg-transparent')}
      >
        <UserAvatar user={person} />
        <span className='flex min-w-0 flex-1 flex-col'>
          <span
            className={cn(
              'truncate font-medium',
              suspended && 'text-muted-foreground'
            )}
          >
            {name}
          </span>
          <span className='truncate text-muted-foreground'>
            {standing(person)}
            {email}
          </span>
        </span>
        <Spending limit={limit} spent={spent} />
      </ListRow>
      <ConfirmDialog
        action='Suspend'
        description='They’re signed out and anything Lab is doing for them stops. Their chats and files are kept, and you can restore their access anytime.'
        onConfirm={() => update.mutate({ id, suspended: true })}
        onOpenChange={setConfirming}
        open={confirming}
        title={`Suspend ${name}?`}
      />
      <ConfirmDialog
        action='Remove'
        description={`They’re signed out and anything Lab is doing for them stops. You can restore their access within ${REMOVAL_DAYS} days. After that, everything they have in Lab is permanently deleted.`}
        onConfirm={() => remove.mutate({ id, removed: true })}
        onOpenChange={setRemoving}
        open={removing}
        title={`Remove ${name}?`}
      />
      <Dialog onOpenChange={setLimiting} open={limiting}>
        <DialogContent className='sm:max-w-md'>
          {limiting && (
            <LimitForm onClose={() => setLimiting(false)} person={person} />
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}

function InviteRow({ invite: { createdAt, email, id } }: { invite: Invite }) {
  const cancel = usePeopleUpdate(cancelInvite);
  const restore = usePeopleUpdate(invitePerson);

  const onCancel = () =>
    cancel.mutate(id, {
      onSuccess: () =>
        undoToast('Invite canceled.', () => restore.mutate(email)),
    });

  return (
    <ListRow
      actions={
        <Options name={email}>
          <DropdownMenuItem
            disabled={cancel.isPending}
            onSelect={onCancel}
            variant='destructive'
          >
            Cancel invite
          </DropdownMenuItem>
        </Options>
      }
    >
      <UserAvatar user={{ image: null, name: email }} />
      <span className='flex min-w-0 flex-1 flex-col'>
        <span className='truncate font-medium'>{email}</span>
        <span className='truncate text-muted-foreground'>
          Invited {shortDate(createdAt)}
        </span>
      </span>
    </ListRow>
  );
}

function RemovedRow({ person }: { person: RemovedPerson }) {
  const { deletesAt, email, id, name } = person;

  const restore = usePeopleUpdate(setRemoved);
  const erase = usePeopleUpdate(deletePerson);

  const [confirming, setConfirming] = useState(false);

  const pending = restore.isPending || erase.isPending;

  return (
    <>
      <ListRow
        actions={
          <Options name={name}>
            <DropdownMenuItem
              disabled={pending}
              onSelect={() => restore.mutate({ id, removed: false })}
            >
              Restore access
            </DropdownMenuItem>
            <DropdownMenuItem
              disabled={pending}
              onSelect={() => setConfirming(true)}
              variant='destructive'
            >
              Delete forever
            </DropdownMenuItem>
          </Options>
        }
      >
        <UserAvatar user={person} />
        <span className='flex min-w-0 flex-1 flex-col'>
          <span className='truncate font-medium text-muted-foreground'>
            {name}
          </span>
          <span className='truncate text-muted-foreground'>{email}</span>
        </span>
        <span className='shrink-0 text-muted-foreground'>
          Deletes on {shortDate(deletesAt)}
        </span>
      </ListRow>
      <ConfirmDialog
        action='Delete forever'
        description='Their chats, projects, files, memories, connectors, and computer will be permanently deleted. This can’t be undone.'
        onConfirm={() => erase.mutate(id)}
        onOpenChange={setConfirming}
        open={confirming}
        title={`Delete everything ${name} has in Lab?`}
      />
    </>
  );
}

export function People() {
  const people = useQuery(peopleQueryOptions);

  const [inviting, setInviting] = useState(false);

  return (
    <>
      <section className='flex flex-col gap-2'>
        <SectionHeading
          actions={
            <Button onClick={() => setInviting(true)} size='sm'>
              <Plus aria-hidden='true' />
              Invite person
            </Button>
          }
        >
          People
        </SectionHeading>
        {people.isPending && <ListSkeleton />}
        {people.isLoadingError && (
          <LoadError onRetry={() => people.refetch()} subject='people' />
        )}
        {people.data && (
          <ul className='flex flex-col gap-0.5'>
            {people.data.people.map((person) => (
              <PersonRow key={person.id} person={person} />
            ))}
          </ul>
        )}
      </section>
      {people.data && people.data.invites.length > 0 && (
        <section className='flex flex-col gap-2'>
          <SectionHeading>Invited</SectionHeading>
          <ul className='flex flex-col gap-0.5'>
            {people.data.invites.map((invite) => (
              <InviteRow key={invite.id} invite={invite} />
            ))}
          </ul>
        </section>
      )}
      {people.data && people.data.removed.length > 0 && (
        <section className='flex flex-col gap-2'>
          <SectionHeading>Removed</SectionHeading>
          <ul className='flex flex-col gap-0.5'>
            {people.data.removed.map((person) => (
              <RemovedRow key={person.id} person={person} />
            ))}
          </ul>
        </section>
      )}
      <Dialog onOpenChange={setInviting} open={inviting}>
        <DialogContent className='sm:max-w-md'>
          {inviting && <InviteForm onClose={() => setInviting(false)} />}
        </DialogContent>
      </Dialog>
    </>
  );
}
