import { skipToken, useQuery } from '@tanstack/react-query';
import type { InferResponseType } from 'hono/client';

import { call, callIfFound, client } from './client';
import { chatKeys } from './conversations';
import { useRefreshMutation } from './mutations';
import { uploadUrl } from './uploads';

const CHANGES_MS = 10_000;

const file = client.conversations[':id'].documents[':uploadId'];

export type ChatDocument = InferResponseType<typeof file.$get, 200>;

export type DocumentVersion = ChatDocument['versions'][number];

export type SavedVersion = Pick<
  DocumentVersion,
  'savedAt' | 'uploadId' | 'version'
>;

export function documentsKey(conversationId: number | undefined) {
  return [...chatKeys.documents, conversationId];
}

export function useEditedDocument(
  conversationId: number | undefined,
  uploadId: string
) {
  return useQuery({
    queryKey: documentsKey(conversationId),
    queryFn:
      conversationId === undefined
        ? skipToken
        : ({ signal }) =>
            call(
              client.conversations[':id'].documents.$get(
                { param: { id: String(conversationId) } },
                { init: { signal } }
              )
            ),
    select: ({ documents }) =>
      documents.find(({ original }) => original === uploadId),
  }).data;
}

export function useChatDocument(
  conversationId: number | undefined,
  uploadId: string | undefined
) {
  return useQuery({
    queryKey: [...documentsKey(conversationId), uploadId],
    queryFn:
      conversationId === undefined || uploadId === undefined
        ? skipToken
        : ({ signal }) =>
            callIfFound(
              file.$get(
                { param: { id: String(conversationId), uploadId } },
                { init: { signal } }
              )
            ),
    refetchInterval: CHANGES_MS,
    retry: false,
  });
}

export function useUploadContent(uploadId: string) {
  return useQuery({
    gcTime: 0,
    queryKey: ['uploads', uploadId],
    queryFn: async ({ signal }) => {
      const response = await fetch(uploadUrl(uploadId), { signal });

      if (!response.ok) {
        throw new Error('Couldn’t load this file.');
      }

      const content = await response.blob();

      return { bytes: await content.arrayBuffer(), content };
    },
    staleTime: 'static',
  });
}

export async function saveChatDocument({
  apart,
  base,
  content,
  conversationId,
  id,
  original,
  session,
}: {
  apart: boolean;
  base: string;
  content: Blob;
  conversationId: number;
  id: string | null;
  original: string;
  session: string;
}) {
  const form = { content: new File([content], 'document'), session };

  if (id === null) {
    return call(
      client.conversations[':id'].documents.$post({
        form: { ...form, uploadId: original },
        param: { id: String(conversationId) },
      })
    );
  }

  const saved = await call(
    client.documents[':id'].$put({
      form: { ...form, base, ...(apart && { apart: 'true' as const }) },
      param: { id },
    })
  );

  return { id, ...saved };
}

export function useRestoreDocument(conversationId: number, id: string | null) {
  return useRefreshMutation(
    async (version: number) => {
      if (id === null) {
        throw new Error('This file has no other versions.');
      }

      return call(
        client.documents[':id'].restore.$post({
          json: { version },
          param: { id },
        })
      );
    },
    { invalidate: [documentsKey(conversationId)] }
  );
}
