import {
  useDeleteChat,
  useMoveChat,
  usePinChat,
  useRenameChat,
} from '@/lib/data/chat-changes';
import { useIsPresent } from 'motion/react';
import { type RefObject, useLayoutEffect } from 'react';

import { arrive, close, land, landed, leave } from './chat-landing';

export function useChatActions(
  chat: { id: number; pinned: boolean; projectId: number | null },
  trigger?: RefObject<HTMLElement | null>
) {
  const present = useIsPresent();

  useLayoutEffect(() => {
    arrive(chat.id, trigger?.current);
  }, [chat.id, trigger]);

  useLayoutEffect(() => {
    if (!present) {
      leave(trigger?.current);
    }
  }, [present, trigger]);

  useLayoutEffect(() => {
    const origin = trigger?.current;

    return () => leave(origin);
  }, [trigger]);

  const landIn = (project: number | null) => {
    if (trigger?.current) {
      land(chat.id, trigger.current, project);
    }
  };

  const listed = () => landed(chat.id);

  const { pin, pinned } = usePinChat(chat, listed);
  const rename = useRenameChat(chat.id);
  const move = useMoveChat(chat.id, listed);
  const remove = useDeleteChat(chat.id);

  return {
    closed: (event: Event) => close(event, chat.id),
    menu: {
      onDelete: () => remove.mutate(),
      onMove: (projectId: number | null) => {
        landIn(projectId);
        move.mutate({ from: chat.projectId, to: projectId });
      },
      onPin: () => {
        landIn(chat.projectId);
        pin(!pinned);
      },
      pinned,
      projectId: chat.projectId,
    },
    rename: rename.mutate,
  };
}
