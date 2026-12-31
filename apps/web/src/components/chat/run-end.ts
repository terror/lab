import { refreshAgentWrites } from '@/lib/data/agent-writes';
import { readConversation } from '@/lib/data/chat-requests';
import { chatKeys } from '@/lib/data/conversations';
import { invalidateAll } from '@/lib/data/mutations';
import { assertNever } from '@lab/protocol/assert';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef } from 'react';

type RunStage = 'connecting' | 'idle' | 'running';

function runStage(ready: boolean, running: boolean): RunStage {
  if (!ready) {
    return 'connecting';
  }

  return running ? 'running' : 'idle';
}

export function useRunEnd(
  id: number,
  ready: boolean,
  running: boolean,
  said?: string
) {
  const stage = runStage(ready, running);

  const queryClient = useQueryClient();

  const ran = useRef(false);

  const { mutate: markRead } = useMutation({
    meta: { background: true },
    mutationFn: (_read: { ended: boolean; said: string | undefined }) =>
      readConversation(id),
    onSettled: (_data, _error, { ended }) =>
      ended
        ? refreshAgentWrites(queryClient)
        : invalidateAll(queryClient, [
            chatKeys.lists,
            chatKeys.artifacts,
            chatKeys.documents,
          ]),
  });

  useEffect(() => {
    switch (stage) {
      case 'connecting':
        return undefined;
      case 'idle': {
        const ended = ran.current;

        ran.current = false;

        if (!document.hidden) {
          markRead({ ended, said });

          return undefined;
        }

        if (ended) {
          void refreshAgentWrites(queryClient);
        }

        const read = () => {
          if (!document.hidden) {
            document.removeEventListener('visibilitychange', read);
            markRead({ ended: false, said });
          }
        };

        document.addEventListener('visibilitychange', read);

        return () => document.removeEventListener('visibilitychange', read);
      }
      case 'running':
        ran.current = true;

        return undefined;
      default:
        return assertNever(stage);
    }
  }, [markRead, queryClient, said, stage]);
}
