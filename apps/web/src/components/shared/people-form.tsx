import { DialogForm } from '@/components/shared/dialog-form';
import { LoadError } from '@/components/shared/load-error';
import { PresenceLabel } from '@/components/shared/presence-label';
import { Checkbox } from '@/components/ui/checkbox';
import { ListRow, ListSkeleton } from '@/components/ui/list-row';
import { UserAvatar } from '@/components/ui/user-avatar';
import { type Presence, usePresence } from '@/lib/data/presence';
import { type ChatPerson, useWorkspacePeople } from '@/lib/data/sharing';
import { useId, useState } from 'react';

export function PersonName({
  person,
  presence,
}: {
  person: ChatPerson;
  presence?: Presence;
}) {
  return (
    <>
      <UserAvatar presence={presence} user={person} />
      <span className='flex min-w-0 flex-1 items-baseline gap-2'>
        <span className='truncate font-medium'>{person.name}</span>
        <PresenceLabel presence={presence} />
      </span>
    </>
  );
}

function PersonOption({
  checked,
  onChange,
  person,
  presence,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  person: ChatPerson;
  presence?: Presence;
}) {
  const id = useId();

  return (
    <ListRow asChild className='mx-0 pr-1.5'>
      <label htmlFor={id}>
        <PersonName person={person} presence={presence} />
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

export type PeopleCopy = { action: string; description: string; title: string };

export function PeopleForm({
  copy: { action, description, title },
  initial,
  onClose,
  onSubmit,
  optional = false,
  pending = false,
}: {
  copy: PeopleCopy;
  initial: string[];
  onClose: () => void;
  onSubmit: (people: string[]) => void;
  optional?: boolean;
  pending?: boolean;
}) {
  const people = useWorkspacePeople();

  const presenceOf = usePresence();

  const [chosen, setChosen] = useState(initial);

  return (
    <DialogForm
      action={action}
      description={description}
      label={title}
      onCancel={onClose}
      onSubmit={() => onSubmit(chosen)}
      ready={!pending && (optional || chosen.length > 0)}
      title={title}
    >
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
              presence={presenceOf(person.id)}
            />
          ))}
        </ul>
      )}
    </DialogForm>
  );
}
