import { ConfirmDialog } from '@/components/shared/confirm-dialog';
import { LoadError } from '@/components/shared/load-error';
import { PeopleForm } from '@/components/shared/people-form';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import { ListSkeleton } from '@/components/ui/list-row';
import {
  useAppPeople,
  useAppPeopleUpdate,
  useLeaveApp,
} from '@/lib/data/artifacts';
import { notify } from '@/lib/feel/notify';
import { useCurrentPath } from '@/lib/location';
import { useNavigate } from '@tanstack/react-router';

type AppPlace = { artifactId: string; conversationId: number };

type Closing = { onClose: () => void; open: boolean };

const title = 'Share this app';

const copy = {
  action: 'Save',
  description:
    'The people you choose can use the app and change what’s saved in it. They get your changes to it too, but can’t see its chat.',
  title,
};

function AppPeople({
  artifactId,
  conversationId,
  onClose,
}: AppPlace & { onClose: () => void }) {
  const people = useAppPeople(conversationId, artifactId);
  const update = useAppPeopleUpdate(conversationId, artifactId);

  if (people.data) {
    return (
      <PeopleForm
        copy={copy}
        initial={people.data.people.map((person) => person.id)}
        onClose={onClose}
        onSubmit={(chosen) => update.mutate(chosen, { onSuccess: onClose })}
        optional
        pending={update.isPending}
      />
    );
  }

  return (
    <>
      <DialogTitle>{title}</DialogTitle>
      {people.isLoadingError ? (
        <LoadError onRetry={() => people.refetch()} subject='people' />
      ) : (
        <ListSkeleton />
      )}
    </>
  );
}

export function ShareApp({ app, onClose, open }: Closing & { app: AppPlace }) {
  return (
    <Dialog onOpenChange={(next) => !next && onClose()} open={open}>
      <DialogContent className='sm:max-w-md'>
        <AppPeople
          artifactId={app.artifactId}
          conversationId={app.conversationId}
          onClose={onClose}
        />
      </DialogContent>
    </Dialog>
  );
}

export function LeaveApp({
  app: { artifactId, conversationId },
  onClose,
  open,
}: Closing & { app: AppPlace }) {
  const navigate = useNavigate();
  const currentPath = useCurrentPath();

  const leave = useLeaveApp(conversationId, artifactId, async () => {
    notify('You left the app.');

    if (currentPath() === `/apps/${conversationId}/${artifactId}`) {
      await navigate({ to: '/library' });
    }
  });

  return (
    <ConfirmDialog
      action='Leave app'
      description='You won’t see it anymore. The person who shared it can add you back.'
      onConfirm={() => leave.mutate()}
      onOpenChange={(next) => !next && onClose()}
      open={open}
      title='Leave this app?'
    />
  );
}
