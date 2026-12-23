import { ChatPeople, LeaveChat } from '@/components/chat/chat-people';
import { useState } from 'react';

export function useSharedMenu(
  { id, owned, shared }: { id: number; owned: boolean; shared: boolean },
  selected: boolean
) {
  const [open, setOpen] = useState<'leave' | 'people'>();

  const onClose = () => setOpen(undefined);

  if (!shared) {
    return { dialogs: undefined, items: {}, onPeople: undefined };
  }

  const onPeople = () => setOpen('people');

  return {
    dialogs: (
      <>
        <ChatPeople id={id} onClose={onClose} open={open === 'people'} />
        <LeaveChat
          id={id}
          onClose={onClose}
          open={open === 'leave'}
          selected={selected}
        />
      </>
    ),
    items: {
      onLeave: owned ? undefined : () => setOpen('leave'),
      onPeople,
    },
    onPeople,
  };
}
