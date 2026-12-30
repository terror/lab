import { DialogForm } from '@/components/shared/dialog-form';
import { Options } from '@/components/shared/options';
import { DropdownMenuItem } from '@/components/ui/dropdown-menu';
import {
  Field,
  FieldDescription,
  FieldError,
  FieldLabel,
} from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { ListRow } from '@/components/ui/list-row';
import { UserAvatar } from '@/components/ui/user-avatar';
import { copyWith } from '@/lib/clipboard';
import { fieldMessage } from '@/lib/data/client';
import {
  type Invite,
  invitePerson,
  useCancelInvite,
  usePeopleUpdate,
} from '@/lib/data/people';
import { signInQueryOptions } from '@/lib/data/sign-in';
import { notify } from '@/lib/feel/notify';
import { shortDate } from '@/lib/format';
import { EMAIL_LENGTH } from '@lab/protocol/lengths';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';

import { SignInLink, SignInLinkDialog } from './sign-in-link';

const emailStatuses = [400, 409];

export function InviteForm({ onClose }: { onClose: () => void }) {
  const [email, setEmail] = useState('');
  const [invited, setInvited] = useState<string>();

  const passwords = useQuery(signInQueryOptions).data?.passwords;

  const add = usePeopleUpdate(invitePerson, emailStatuses);

  const onSubmit = () => {
    add.mutate(email.trim(), {
      onSuccess: (_, added) => {
        if (passwords) {
          setInvited(added.toLowerCase());
          return;
        }

        notify(`${added} can now sign in.`, {
          action: {
            label: 'Copy link',
            onClick: () => copyWith('Link copied.', window.location.origin),
          },
        });
        onClose();
      },
    });
  };

  if (invited) {
    return <SignInLink email={invited} />;
  }

  return (
    <DialogForm
      action='Invite'
      description='They get their own chats and memory, and use your providers.'
      label='Invite person'
      onCancel={onClose}
      onSubmit={onSubmit}
      ready={Boolean(email.trim()) && !add.isPending}
      title='Invite person'
    >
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
          {passwords
            ? 'They’ll sign in with it and a password they choose.'
            : 'The Google account they’ll sign in with.'}
        </FieldDescription>
        <FieldError>{fieldMessage(add.error, emailStatuses)}</FieldError>
      </Field>
    </DialogForm>
  );
}

export function InviteRow({ invite }: { invite: Invite }) {
  const cancel = useCancelInvite();
  const [linking, setLinking] = useState(false);

  const passwords = useQuery(signInQueryOptions).data?.passwords;

  const { createdAt, email } = invite;

  return (
    <ListRow
      actions={
        <Options name={email}>
          {passwords && (
            <DropdownMenuItem onSelect={() => setLinking(true)}>
              New sign-in link
            </DropdownMenuItem>
          )}
          <DropdownMenuItem
            disabled={cancel.isPending}
            onSelect={() => cancel.mutate(invite)}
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
      {linking && (
        <SignInLinkDialog email={email} onClose={() => setLinking(false)} />
      )}
    </ListRow>
  );
}
