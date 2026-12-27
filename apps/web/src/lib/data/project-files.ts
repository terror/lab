import { MAX_ATTACHMENT_TEXT } from '@lab/server/schemas';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';

import { readAttachment } from './attachments';
import { call, client } from './client';
import { useRefreshMutation } from './mutations';
import { projectsQueryOptions } from './projects';

const limit = { chars: MAX_ATTACHMENT_TEXT, model: 'a project' };

function filesKey(projectId: number) {
  return ['project-files', projectId];
}

export function useProjectFiles(projectId: number) {
  return useQuery({
    queryKey: filesKey(projectId),
    queryFn: ({ signal }) =>
      call(
        client.projects[':id'].files.$get(
          { param: { id: String(projectId) } },
          { init: { signal } }
        )
      ),
    select: ({ files }) => files,
  });
}

async function addProjectFile(projectId: number, file: File) {
  const [attachment] = await readAttachment(file, limit);

  if (attachment?.type !== 'file') {
    throw new Error(
      `Couldn’t read any text in ${file.name}. Add text files, PDFs, Word or Excel files.`
    );
  }

  const { name, text, uploadId } = attachment;

  await call(
    client.projects[':id'].files.$post({
      json: { name, text, uploadId },
      param: { id: String(projectId) },
    })
  );
}

export function useAddProjectFiles(projectId: number) {
  const [errors, setErrors] = useState<string[]>([]);

  const { isPending, mutate } = useRefreshMutation(
    async (files: File[]) => {
      const messages: string[] = [];

      for (const file of files) {
        try {
          await addProjectFile(projectId, file);
        } catch (error) {
          messages.push(error instanceof Error ? error.message : String(error));
        }
      }

      if (messages.length > 0) {
        setErrors((current) => [...new Set([...current, ...messages])]);

        throw new Error(messages.join(' '));
      }
    },
    {
      inlineError: true,
      invalidate: [filesKey(projectId), projectsQueryOptions.queryKey],
      scope: `project-files:${projectId}`,
    }
  );

  const add = (files: File[]) => {
    if (!isPending) {
      setErrors([]);
    }

    mutate(files);
  };

  return { add, errors, isPending };
}

export function useRemoveProjectFile(projectId: number) {
  return useRefreshMutation(
    async (fileId: number) => {
      await call(
        client.projects[':id'].files[':fileId'].$delete({
          param: { fileId: String(fileId), id: String(projectId) },
        })
      );
    },
    { invalidate: [filesKey(projectId), projectsQueryOptions.queryKey] }
  );
}
