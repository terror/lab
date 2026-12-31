import { SignInLinkDialog } from '@/components/settings/sign-in-link';
import { CompactLoadError, ListStatus } from '@/components/shared/load-error';
import { Button } from '@/components/ui/button';
import { Field, FieldError, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { UserAvatar } from '@/components/ui/user-avatar';
import { copyWith } from '@/lib/clipboard';
import { fieldMessage } from '@/lib/data/client';
import {
  type Invite as Invited,
  invitePerson,
  peopleQueryOptions,
  signInLinkQueryOptions,
  usePeopleUpdate,
} from '@/lib/data/people';
import { signInQueryOptions } from '@/lib/data/sign-in';
import { shortDate } from '@/lib/format';
import { EMAIL_LENGTH } from '@lab/protocol/lengths';
import { useQuery } from '@tanstack/react-query';
import { Link, Lock, Wallet } from 'lucide-react';
import { type SubmitEvent, useState } from 'react';

import { Continue, Facts, PanelCard, Step } from './shell';

const emailStatuses = [400, 409];

const facts = [
  {
    icon: Link,
    text: 'Lab doesn’t send email. Invite someone, then copy the link for them.',
    title: 'Send the link yourself',
  },
  {
    icon: Lock,
    text: 'Settings shows what people spend, not what they write.',
    title: 'Chats stay private',
  },
  {
    icon: Wallet,
    text: 'Change it in Settings → Workspace.',
    title: 'A limit for each person',
  },
];

function CopyButton({ email, link }: { email: string; link?: string }) {
  return (
    <Button
      aria-label={`Copy link for ${email}`}
      className='h-9 px-3.25 max-lg:h-11'
      disabled={!link}
      onClick={() => copyWith('Link copied.', link ?? '')}
      variant='outline'
    >
      Copy link
    </Button>
  );
}

function CopySignInLink({ email }: { email: string }) {
  const link = useQuery(signInLinkQueryOptions(email));

  return link.isError ? (
    <Button
      aria-label={`Try the link for ${email} again`}
      className='h-9 px-3.25 max-lg:h-11'
      disabled={link.isFetching}
      onClick={() => void link.refetch()}
      variant='outline'
    >
      Retry
    </Button>
  ) : (
    <CopyButton email={email} link={link.data} />
  );
}

function NewSignInLink({ email }: { email: string }) {
  const [open, setOpen] = useState(false);

  return (
    <>
      <Button
        aria-label={`New sign-in link for ${email}`}
        className='h-9 px-3.25 max-lg:h-11'
        onClick={() => setOpen(true)}
        variant='outline'
      >
        New link
      </Button>
      {open && (
        <SignInLinkDialog email={email} onClose={() => setOpen(false)} />
      )}
    </>
  );
}

function InvitedRow({
  added,
  invite: { createdAt, email },
  passwords,
}: {
  added: boolean;
  invite: Invited;
  passwords: boolean | undefined;
}) {
  return (
    <li className='flex min-h-15 items-center gap-3 rounded-xl px-2 py-2 lg:px-2.5'>
      <UserAvatar user={{ image: null, name: email }} />
      <div className='flex min-w-0 flex-1 flex-col'>
        <span className='truncate text-sm font-medium'>{email}</span>
        <span className='text-xs/4.5 text-muted-foreground'>
          {passwords === false
            ? 'Can now sign in'
            : `Invited ${shortDate(createdAt)}`}
        </span>
      </div>
      {passwords === false && (
        <CopyButton email={email} link={window.location.origin} />
      )}
      {passwords && added && <CopySignInLink email={email} />}
      {passwords && !added && <NewSignInLink email={email} />}
    </li>
  );
}

function Invites() {
  const people = useQuery(peopleQueryOptions);
  const [email, setEmail] = useState('');
  const [added, setAdded] = useState<string[]>([]);

  const signIn = useQuery(signInQueryOptions);

  const passwords = signIn.data?.passwords;

  const add = usePeopleUpdate(invitePerson, emailStatuses);

  const submit = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();

    add.mutate(email.trim(), {
      onSuccess: (_, invited) => {
        setAdded((current) => [...current, invited.toLowerCase()]);
        setEmail((current) => (current.trim() === invited ? '' : current));
      },
    });
  };

  return (
    <PanelCard className='p-1 lg:p-2.5'>
      <form
        aria-label='Invite person'
        className='p-2 lg:p-2.5'
        onSubmit={submit}
      >
        <Field>
          <FieldLabel htmlFor='invite-email'>Email</FieldLabel>
          <div className='flex gap-2'>
            <Input
              autoComplete='off'
              data-1p-ignore
              id='invite-email'
              maxLength={EMAIL_LENGTH}
              onChange={(event) => setEmail(event.target.value)}
              placeholder='ana@example.com'
              type='email'
              value={email}
            />
            <Button disabled={!email.trim() || add.isPending} type='submit'>
              Invite
            </Button>
          </div>
          <FieldError>{fieldMessage(add.error, emailStatuses)}</FieldError>
        </Field>
      </form>
      <ListStatus query={people} subject='people' />
      {signIn.isLoadingError && (
        <CompactLoadError
          className='px-2 lg:px-2.5'
          onRetry={() => signIn.refetch()}
          subject='links'
        />
      )}
      {people.data && people.data.invites.length > 0 && (
        <ul aria-label='Invited' className='flex flex-col'>
          {people.data.invites.map((invite) => (
            <InvitedRow
              key={invite.id}
              added={added.includes(invite.email)}
              invite={invite}
              passwords={passwords}
            />
          ))}
        </ul>
      )}
    </PanelCard>
  );
}

export function Invite({
  leaving,
  onContinue,
}: {
  leaving: boolean;
  onContinue: () => void;
}) {
  return (
    <Step
      actions={
        <Continue disabled={leaving} onClick={onContinue}>
          Start chatting
        </Continue>
      }
      lead='They get their own chats and memory, and use your providers.'
      panel={<Invites />}
      panelFirst
      title='Invite your household'
    >
      <Facts facts={facts} />
    </Step>
  );
}
