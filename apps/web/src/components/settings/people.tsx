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
import { Input } from '@/components/ui/input';
import { ListRow, ListSkeleton } from '@/components/ui/list-row';
import { PageHeader } from '@/components/ui/page';
import { SectionHeading } from '@/components/ui/section-heading';
import {
  type Invite,
  type Person,
  cancelInvite,
  emailInvite,
  invitePerson,
  peopleQueryOptions,
  restoreInvite,
  setSuspended,
  usePeopleUpdate,
} from '@/lib/data/people';
import { undoToast } from '@/lib/data/undo';
import { shortDate } from '@/lib/format';
import { cn } from '@/lib/utils';
import { EMAIL_LENGTH } from '@lab/server/lengths';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Check, Copy, Ellipsis, Plus } from 'lucide-react';
import { type ReactNode, type SubmitEvent, useState } from 'react';
import { toast } from 'sonner';

function CopyLink({ variant }: { variant?: 'ghost' }) {
  const [copied, setCopied] = useState(false);

  const Icon = copied ? Check : Copy;

  return (
    <Button
      variant={variant}
      onClick={() =>
        void navigator.clipboard
          .writeText(window.location.origin)
          .then(() => setCopied(true))
      }
    >
      <Icon aria-hidden='true' />
      {copied ? 'Copied' : 'Copy link'}
    </Button>
  );
}

type Delivery = 'failed' | 'off' | 'sent';

function delivery(canEmail: boolean, emailed: boolean): Delivery {
  if (emailed) {
    return 'sent';
  }

  return canEmail ? 'failed' : 'off';
}

function InviteSent({
  email,
  onClose,
}: {
  email: string;
  onClose: () => void;
}) {
  return (
    <div className='flex flex-col gap-6'>
      <DialogHeader>
        <DialogTitle>Invite sent</DialogTitle>
        <DialogDescription className='wrap-anywhere'>
          Lab emailed {email} a link to sign in with Google.
        </DialogDescription>
      </DialogHeader>
      <DialogFooter>
        <CopyLink variant='ghost' />
        <Button onClick={onClose}>Done</Button>
      </DialogFooter>
    </div>
  );
}

const undelivered = {
  failed: 'Lab couldn’t send the email.',
  off: 'Lab doesn’t send email.',
};

function SendLink({
  email,
  onClose,
  reason,
}: {
  email: string;
  onClose: () => void;
  reason: keyof typeof undelivered;
}) {
  return (
    <div className='flex flex-col gap-6'>
      <DialogHeader>
        <DialogTitle>Send them the link</DialogTitle>
        <DialogDescription className='wrap-anywhere'>
          {undelivered[reason]} {email} can now sign in with Google at{' '}
          {window.location.host}.
        </DialogDescription>
      </DialogHeader>
      <DialogFooter>
        <Button onClick={onClose} variant='ghost'>
          Done
        </Button>
        <CopyLink />
      </DialogFooter>
    </div>
  );
}

function InviteForm({ onClose }: { onClose: () => void }) {
  const [email, setEmail] = useState('');

  const add = usePeopleUpdate(invitePerson, true);

  if (add.isSuccess) {
    const result = delivery(add.data.canEmail, add.data.emailed);

    return result === 'sent' ? (
      <InviteSent email={add.variables} onClose={onClose} />
    ) : (
      <SendLink email={add.variables} onClose={onClose} reason={result} />
    );
  }

  const onSubmit = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    add.mutate(email.trim());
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
        <Button
          aria-label={`Options for ${name}`}
          size='icon-sm'
          variant='quiet'
        >
          <Ellipsis aria-hidden='true' />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align='end'>{children}</DropdownMenuContent>
    </DropdownMenu>
  );
}

function PersonRow({ person }: { person: Person }) {
  const { admin, email, id, name, suspended } = person;

  const update = usePeopleUpdate(setSuspended);

  const [confirming, setConfirming] = useState(false);

  return (
    <>
      <ListRow
        actions={
          !admin && (
            <Options name={name}>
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
            </Options>
          )
        }
        className={cn(admin && 'pr-1.5 hover:bg-transparent')}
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
            {suspended && 'Suspended · '}
            {email}
          </span>
        </span>
        {admin && <span className='shrink-0 text-muted-foreground'>Admin</span>}
      </ListRow>
      <ConfirmDialog
        action='Suspend'
        description='They’re signed out and anything Lab is doing for them stops. Their chats and files are kept, and you can restore their access anytime.'
        onConfirm={() => update.mutate({ id, suspended: true })}
        onOpenChange={setConfirming}
        open={confirming}
        title={`Suspend ${name}?`}
      />
    </>
  );
}

function InviteRow({
  canEmail,
  invite: { createdAt, email, id },
}: {
  canEmail: boolean;
  invite: Invite;
}) {
  const cancel = usePeopleUpdate(cancelInvite);
  const restore = usePeopleUpdate(restoreInvite);

  const resend = useMutation({
    mutationFn: emailInvite,
    onSuccess: () => toast(`Emailed ${email}.`),
  });

  const onCancel = () =>
    cancel.mutate(id, {
      onSuccess: () =>
        undoToast('Invite canceled.', () => restore.mutate(email)),
    });

  return (
    <ListRow
      actions={
        <Options name={email}>
          {canEmail && (
            <DropdownMenuItem
              disabled={resend.isPending}
              onSelect={() => resend.mutate(id)}
            >
              Resend email
            </DropdownMenuItem>
          )}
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

export function People() {
  const people = useQuery(peopleQueryOptions);

  const [inviting, setInviting] = useState(false);

  return (
    <>
      <PageHeader
        actions={
          <Button onClick={() => setInviting(true)} size='sm'>
            <Plus aria-hidden='true' />
            Invite person
          </Button>
        }
        description='Who can use Lab. Everyone’s chats stay private.'
        title='People'
      />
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
      {people.data && people.data.invites.length > 0 && (
        <section className='flex flex-col gap-2'>
          <SectionHeading>Invited</SectionHeading>
          <ul className='flex flex-col gap-0.5'>
            {people.data.invites.map((invite) => (
              <InviteRow
                key={invite.id}
                canEmail={people.data.canEmail}
                invite={invite}
              />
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
