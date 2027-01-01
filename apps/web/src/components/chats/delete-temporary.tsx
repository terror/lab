import { ConfirmDialog } from '@/components/shared/confirm-dialog';
import { chatKeys } from '@/lib/data/conversations';
import { clearDraft } from '@/lib/data/drafts';
import { useRefreshMutation } from '@/lib/data/mutations';
import { moveToTrash } from '@/lib/data/trash';
import { notify } from '@/lib/feel/notify';
import { useCurrentPath } from '@/lib/location';
import { useNavigate } from '@tanstack/react-router';

export function DeleteTemporary({
  id,
  onClose,
  open,
}: {
  id: number;
  onClose: () => void;
  open: boolean;
}) {
  const navigate = useNavigate();
  const currentPath = useCurrentPath();

  const remove = useRefreshMutation(
    () => moveToTrash({ id, kind: 'conversation' }),
    {
      invalidate: [chatKeys.all],
      onSuccess: async () => {
        clearDraft(id);
        notify('Temporary chat deleted.');

        if (currentPath() === `/c/${id}`) {
          await navigate({ to: '/' });
        }
      },
    }
  );

  return (
    <ConfirmDialog
      action='Delete'
      description='It doesn’t go to the Trash. This can’t be undone.'
      onConfirm={() => remove.mutate()}
      onOpenChange={onClose}
      open={open}
      title='Delete this temporary chat?'
    />
  );
}
