import { MAX_ATTACHMENT_TEXT } from '@lab/server/schemas';
import { useQuery } from '@tanstack/react-query';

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
  return useRefreshMutation(
    async (files: File[]) => {
      const results = await Promise.allSettled(
        files.map((file) => addProjectFile(projectId, file))
      );

      const failed = results.find((result) => result.status === 'rejected');

      if (failed) {
        throw failed.reason;
      }
    },
    {
      inlineError: true,
      invalidate: [filesKey(projectId), projectsQueryOptions.queryKey],
    }
  );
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
