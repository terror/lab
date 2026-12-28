import { ConfirmDialog } from '@/components/shared/confirm-dialog';
import { Options } from '@/components/shared/options';
import { PresenceLabel } from '@/components/shared/presence-label';
import { UserAvatar } from '@/components/sidebar/account-menu';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { DropdownMenuItem } from '@/components/ui/dropdown-menu';
import { ListRow } from '@/components/ui/list-row';
import {
  type Person,
  setRemoved,
  setSuspended,
  usePeopleUpdate,
} from '@/lib/data/people';
import { usePresence } from '@/lib/data/presence';
import { cn } from '@/lib/utils';
import { REMOVAL_DAYS } from '@lab/protocol/lengths';
import { useState } from 'react';

import { LimitForm, Spending } from './person-limit';

function standing({ admin, suspended }: Person) {
  if (admin) {
    return 'Admin · ';
  }

  return suspended ? 'Suspended · ' : '';
}

export function PersonRow({ person }: { person: Person }) {
  const { admin, email, id, limit, name, spent, suspended } = person;

  const presenceOf = usePresence();

  const presence = suspended ? undefined : presenceOf(id);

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
        <UserAvatar presence={presence} user={person} />
        <span className='flex min-w-0 flex-1 flex-col'>
          <span className='flex min-w-0 items-baseline gap-2'>
            <span
              className={cn(
                'truncate font-medium',
                suspended && 'text-muted-foreground'
              )}
            >
              {name}
            </span>
            <PresenceLabel presence={presence} />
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
