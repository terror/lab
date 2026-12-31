import type { RefObject } from 'react';

import { useChatActions } from './chat-actions';
import { useRenaming } from './chat-rename';
import { useTrace } from './chat-trace';
import { useSharedMenu } from './shared-menu';

export function useChatOptions(
  chat: Parameters<typeof useChatActions>[0] & {
    owned: boolean | undefined;
  },
  trigger: RefObject<HTMLElement | null>,
  { listed }: { listed: boolean }
) {
  const { editing, onCloseAutoFocus, start, stop } = useRenaming(trigger);

  const actions = useChatActions(chat, listed ? trigger : undefined);

  const { dialogs, items, onPeople } = useSharedMenu({
    ...chat,
    owned: chat.owned === true,
  });

  const { onView, sheet } = useTrace({
    ...chat,
    owned: chat.owned !== false,
  });

  return {
    dialogs: (
      <>
        {dialogs}
        {sheet}
      </>
    ),
    items: {
      ...actions.menu,
      ...items,
      onRename: start,
      onTrace: onView && (() => onView()),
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
