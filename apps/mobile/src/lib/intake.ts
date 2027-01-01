import {
  attachmentLimitMessage,
  tooManyPages,
} from '@lab/protocol/attachments';
import type { AttachedFile } from '@lab/protocol/schemas';

type Group = { files: AttachedFile[]; name: string };

function messageOf(reason: unknown) {
  return reason instanceof Error ? reason.message : String(reason);
}

export function takeIn(
  results: readonly PromiseSettledResult<Group>[],
  room: number
) {
  const files: AttachedFile[] = [];
  const problems: string[] = [];

  for (const result of results) {
    if (result.status === 'rejected') {
      problems.push(messageOf(result.reason));
    } else if (files.length + result.value.files.length <= room) {
      files.push(...result.value.files);
    } else {
      problems.push(
        result.value.files.length > 1
          ? tooManyPages(result.value.name, result.value.files.length)
          : attachmentLimitMessage
      );
    }
  }

  return { files, problem: problems[0] };
}
