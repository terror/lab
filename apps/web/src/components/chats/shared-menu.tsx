import {
  ChatPeople,
  LeaveChat,
  ShareChat,
} from '@/components/chats/chat-people';
import { useWorkspacePeople } from '@/lib/data/sharing';
import { useCloseOnLeave } from '@/lib/location';
import { useState } from 'react';

export function useSharedMenu({
  id,
  owned,
  shared,
}: {
  id: number;
  owned: boolean;
  shared: boolean;
}) {
  const people = useWorkspacePeople();

  const [open, setOpen] = useState<'leave' | 'people' | 'share'>();

  const onClose = () => setOpen(undefined);

  useCloseOnLeave(open !== undefined, onClose);

  const onPeople = shared ? () => setOpen('people') : undefined;

  const sharable = owned && !shared && (people.data?.people ?? []).length > 0;

  return {
    dialogs: (
      <>
        {shared && (
          <>
            <ChatPeople id={id} onClose={onClose} open={open === 'people'} />
            <LeaveChat id={id} onClose={onClose} open={open === 'leave'} />
          </>
        )}
        <ShareChat id={id} onClose={onClose} open={open === 'share'} />
      </>
    ),
    items: {
      onLeave: shared && !owned ? () => setOpen('leave') : undefined,
      onPeople,
      onShare: sharable ? () => setOpen('share') : undefined,
    },
    onPeople,
  };
}
