import { DialogForm } from '@/components/shared/dialog-form';
import { Options } from '@/components/shared/options';
import { UserAvatar } from '@/components/sidebar/account-menu';
import { DropdownMenuItem } from '@/components/ui/dropdown-menu';
import {
  Field,
  FieldDescription,
  FieldError,
  FieldLabel,
} from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { ListRow } from '@/components/ui/list-row';
import { copyText } from '@/lib/clipboard';
import { fieldMessage } from '@/lib/data/client';
import {
  type Invite,
  invitePerson,
  useCancelInvite,
  usePeopleUpdate,
} from '@/lib/data/people';
import { notify, notifyError } from '@/lib/feel/notify';
import { shortDate } from '@/lib/format';
import { EMAIL_LENGTH } from '@lab/protocol/lengths';
import { useState } from 'react';

const emailStatuses = [400, 409];

export function InviteForm({ onClose }: { onClose: () => void }) {
  const [email, setEmail] = useState('');

  const add = usePeopleUpdate(invitePerson, emailStatuses);

  const onSubmit = () => {
    add.mutate(email.trim(), {
      onSuccess: (_, invited) => {
        notify(`${invited} can now sign in.`, {
          action: {
            label: 'Copy link',
            onClick: () =>
              void copyText(window.location.origin)
                .then(() => notify('Link copied.'))
                .catch((error: Error) => notifyError(error.message)),
          },
        });
        onClose();
      },
    });
  };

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
          The Google account they’ll sign in with.
        </FieldDescription>
        <FieldError>{fieldMessage(add.error, emailStatuses)}</FieldError>
      </Field>
    </DialogForm>
  );
}

export function InviteRow({ invite }: { invite: Invite }) {
  const cancel = useCancelInvite();

  const { createdAt, email } = invite;

  return (
    <ListRow
      actions={
        <Options name={email}>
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
    </ListRow>
  );
}
