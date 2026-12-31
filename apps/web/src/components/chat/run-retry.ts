import { useSlip } from '@/components/chat/run-failure';
import { retryChat } from '@/lib/data/chat-requests';
import { refreshChatLists } from '@/lib/data/conversations';
import type { ModelChoice } from '@/lib/data/models';
import { useMoment } from '@/lib/feel/moment';
import type { RunEnding } from '@lab/protocol/schemas';
import { useMutation, useQueryClient } from '@tanstack/react-query';

const ignore = () => undefined;

export function useRunRetry(
  id: number,
  running: boolean,
  failure: RunEnding | undefined
) {
  const queryClient = useQueryClient();

  const retry = useMutation({
    mutationFn: (model?: ModelChoice) => retryChat(id, model),
    onSuccess: () => refreshChatLists(queryClient),
  });

  const slipped = useSlip(running, failure);

  const slip = useMoment('run.slip', { when: slipped }).on && slipped;

  const broken = slip ? 'error' : 'broken';

  return {
    mark: retry.isPending ? 'recover' : broken,
    onRetry: retry.isPending
      ? ignore
      : (model?: ModelChoice) => retry.mutate(model),
    slip,
  } as const;
}
