import { useBranch } from '@/lib/data/branches';
import {
  useMoveChat,
  usePinChat,
  useRenameChat,
} from '@/lib/data/chat-changes';
import { useMoveToTrash } from '@/lib/data/trash';
import { useIsPresent } from 'motion/react';
import { type RefObject, useLayoutEffect } from 'react';

import { arrive, close, land, landed, leave } from './chat-landing';

export function useChatActions(
  chat: {
    id: number;
    pinned: boolean;
    projectId: number | null;
    shared: boolean;
  },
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
  const remove = useMoveToTrash(
    { id: chat.id, kind: 'conversation' },
    (path) => path === `/c/${chat.id}`
  );
  const branch = useBranch(chat.id);

  return {
    closed: (event: Event) => close(event, chat.id),
    menu: {
      onDelete: () => remove.mutate(),
      onFork: chat.shared ? undefined : () => branch.mutate({ kind: 'fork' }),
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
