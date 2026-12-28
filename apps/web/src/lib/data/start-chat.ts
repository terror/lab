import { useCurrentPath } from '@/lib/location';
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
  { people, projectId }: { people?: string[]; projectId?: number }
) {
  const { id } = await call(
    client.conversations.$post({
      json: {
        attachments,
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
  people,
  projectId,
}: {
  background?: boolean;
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
      createConversation(content, attachments, model, { people, projectId }),
    onMutate: currentPath,
    onSuccess: async (id, _variables, from) => {
      if (!background && currentPath() === from) {
        await navigate({ params: { id }, to: '/c/$id' });
      }

      void refreshChatLists(queryClient);
    },
  });
}
