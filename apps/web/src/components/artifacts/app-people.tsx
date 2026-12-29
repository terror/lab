import { ConfirmDialog } from '@/components/shared/confirm-dialog';
import { LoadError } from '@/components/shared/load-error';
import { PeopleForm } from '@/components/shared/people-form';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import { ListSkeleton } from '@/components/ui/list-row';
import {
  useAppPeople,
  useAppPeopleUpdate,
  useDeleteApp,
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

function useClosePage({ artifactId, conversationId }: AppPlace) {
  const navigate = useNavigate();
  const currentPath = useCurrentPath();

  return async () => {
    if (currentPath() === `/apps/${conversationId}/${artifactId}`) {
      await navigate({ to: '/library' });
    }
  };
}

export function DeleteApp({
  app,
  onClose,
  open,
}: Closing & { app: AppPlace & { title: string } }) {
  const closePage = useClosePage(app);

  const remove = useDeleteApp(app.conversationId, app.artifactId, closePage);

  return (
    <ConfirmDialog
      action='Delete forever'
      description='Everything saved in it will be permanently deleted too, for everyone who uses it. This can’t be undone.'
      onConfirm={() => remove.mutate()}
      onOpenChange={(next) => !next && onClose()}
      open={open}
      title={`Delete ${app.title} forever?`}
    />
  );
}

export function LeaveApp({ app, onClose, open }: Closing & { app: AppPlace }) {
  const closePage = useClosePage(app);

  const leave = useLeaveApp(app.conversationId, app.artifactId, () => {
    notify('You left the app.');

    return closePage();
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
