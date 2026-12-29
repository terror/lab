import { useCurrentPath } from '@/lib/location';
import type { ComputerPlace } from '@lab/protocol/details';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';

import type { Attachment } from './attachments';
import { call, client } from './client';
import { conversationsQueryKey, refreshChatLists } from './conversations';
import type { ModelChoice } from './models';

async function createConversation(
  content: string,
  attachments: Attachment[],
  model: ModelChoice | undefined,
  {
    computer,
    people,
    projectId,
  }: { computer?: ComputerPlace; people?: string[]; projectId?: number }
) {
  const { id } = await call(
    client.conversations.$post({
      json: {
        attachments,
        computer,
        content,
        model: model && { id: model.id, provider: model.provider },
        people,
        projectId,
        thinkingLevel: model?.thinkingLevel,
      },
    })
  );

  return id;
}

export const startChatKey = [...conversationsQueryKey, 'start'];

const backgroundChatKey = [...conversationsQueryKey, 'background'];

export function useStartChat({
  background = false,
  computer,
  people,
  projectId,
}: {
  background?: boolean;
  computer?: ComputerPlace;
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
      createConversation(content, attachments, model, {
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
