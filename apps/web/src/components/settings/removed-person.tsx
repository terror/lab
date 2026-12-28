import { ConfirmDialog } from '@/components/shared/confirm-dialog';
import { Options } from '@/components/shared/options';
import { UserAvatar } from '@/components/sidebar/account-menu';
import { DropdownMenuItem } from '@/components/ui/dropdown-menu';
import { ListRow } from '@/components/ui/list-row';
import {
  type RemovedPerson,
  deletePerson,
  setRemoved,
  usePeopleUpdate,
} from '@/lib/data/people';
import { shortDate } from '@/lib/format';
import { useState } from 'react';

export function RemovedRow({ person }: { person: RemovedPerson }) {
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
