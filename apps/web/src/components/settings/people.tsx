import { LoadError } from '@/components/shared/load-error';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { ListSkeleton } from '@/components/ui/list-row';
import { SectionHeading } from '@/components/ui/section-heading';
import { peopleQueryOptions } from '@/lib/data/people';
import { useQuery } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import { useState } from 'react';

import { InviteForm, InviteRow } from './invites';
import { PersonRow } from './person-row';
import { RemovedRow } from './removed-person';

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
