import { useCurrentPath } from '@/lib/location';
import type { ComputerPlace } from '@lab/protocol/details';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';

import type { Attachment } from './attachments';
import { sendOnce } from './chat-requests';
import { call, client } from './client';
import { conversationsQueryKey, refreshChatLists } from './conversations';
import type { DraftId } from './drafts';
import type { ModelChoice } from './models';

async function createConversation(
  draft: DraftId,
  content: string,
  attachments: Attachment[],
  model: ModelChoice | undefined,
  {
    computer,
    people,
    projectId,
  }: { computer?: ComputerPlace; people?: string[]; projectId?: number }
) {
  const start = {
    computer,
    content,
    model: model && { id: model.id, provider: model.provider },
    people,
    projectId,
    thinkingLevel: model?.thinkingLevel,
  };

  const { id } = await sendOnce(
    draft,
    JSON.stringify(start),
    attachments,
    (requestId) =>
      call(
        client.conversations.$post({
          json: { ...start, attachments, requestId },
        })
      )
  );

  return id;
}

export const startChatKey = [...conversationsQueryKey, 'start'];

const backgroundChatKey = [...conversationsQueryKey, 'background'];

export function useStartChat({
  background = false,
  computer,
  draft = 'new',
  people,
  projectId,
}: {
  background?: boolean;
  computer?: ComputerPlace;
  draft?: DraftId;
  people?: string[];
  projectId?: number;
} = {}) {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const currentPath = useCurrentPath();

  return useMutation({
    mutationKey: background ? backgroundChatKey : startChatKey,
    mutationFn: ({
      attachments,
      content,
      model,
    }: {
      attachments: Attachment[];
      content: string;
      model: ModelChoice | undefined;
    }) =>
      createConversation(draft, content, attachments, model, {
        computer,
        people,
        projectId,
      }),
    onMutate: currentPath,
    onSuccess: async (id, _variables, from) => {
      if (!background && currentPath() === from) {
        await navigate({ params: { id }, to: '/c/$id' });
      }

      void refreshChatLists(queryClient);
    },
  });
}
