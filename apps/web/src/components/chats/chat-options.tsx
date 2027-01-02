import { useAfterClose } from '@/components/ui/use-after-close';
import { useCloseOnLeave } from '@/lib/location';
import { type RefObject, useState } from 'react';

import { useChatActions } from './chat-actions';
import { useRenaming } from './chat-rename';
import { useTrace } from './chat-trace';
import { DeleteTemporary } from './delete-temporary';
import { useSharedMenu } from './shared-menu';

export function useChatOptions(
  chat: Parameters<typeof useChatActions>[0] & {
    owned: boolean | undefined;
    temporary?: boolean;
  },
  trigger: RefObject<HTMLElement | null>,
  { listed, onChoose }: { listed: boolean; onChoose?: () => void }
) {
  const { afterClose, onCloseAutoFocus } = useAfterClose();

  const { editing, start, stop } = useRenaming(trigger);

  const actions = useChatActions(chat, listed ? trigger : undefined);

  const { dialogs, items, onPeople } = useSharedMenu({
    ...chat,
    owned: chat.owned === true,
  });

  const [deleting, setDeleting] = useState(false);

  useCloseOnLeave(deleting, () => setDeleting(false));

  const { onView, sheet } = useTrace({
    ...chat,
    owned: chat.owned !== false,
  });

  return {
    afterClose,
    dialogs: (
      <>
        {dialogs}
        {sheet}
        {chat.temporary && (
          <DeleteTemporary
            id={chat.id}
            onClose={() => setDeleting(false)}
            open={deleting}
          />
        )}
      </>
    ),
    items: {
      ...actions.menu,
      ...items,
      ...(chat.temporary && { onDelete: () => setDeleting(true) }),
      onChoose: onChoose && (() => afterClose(onChoose)),
      onRename: () => afterClose(start),
      onTrace: onView && (() => onView()),
      temporary: chat.temporary,
    },
    onCloseAutoFocus: (event: Event) => {
      onCloseAutoFocus(event);
      actions.closed(event);
    },
    onPeople,
    renaming: editing && {
      onCancel: stop,
      onSubmit: (title: string) => {
        stop();
        actions.rename(title);
      },
    },
  };
}
