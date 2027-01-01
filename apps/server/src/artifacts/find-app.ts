import type { Context } from '@earendil-works/chord/context';
import type { ToolExecutionApi } from '@earendil-works/pi-durable';
import { failure, int, opt } from '@lab/harness';

import { toConversationId } from '../core/ids';
import { readArtifact } from '../transcript/artifacts';
import { requirePayer } from '../transcript/payer';
import { appChat } from './reach';

export const chatParameter = opt(
  int({
    description:
      'The chat the artifact is in, from artifact_list. Defaults to this chat.',
    minimum: 1,
  })
);

type Target = { chat?: number; id: string };

export async function findArtifact(
  api: ToolExecutionApi,
  context: Context,
  { chat, id }: Target
) {
  const reached = await appChat(
    api.conversationId,
    id,
    chat === undefined ? undefined : toConversationId(chat)
  );

  if (!reached) {
    return undefined;
  }

  const place = { artifactId: id, conversationId: reached.id };

  const artifact = await readArtifact(place, context);

  return artifact && { ...reached, artifact, place, title: artifact.title };
}

type Found = NonNullable<Awaited<ReturnType<typeof findArtifact>>>;

export function missing(id: string) {
  return failure(`No artifact has the id "${id}".`);
}

export function foreign(title: string) {
  return failure(`"${title}" is someone else's, so only they can change it.`);
}

export async function withArtifact<T>(
  api: ToolExecutionApi,
  context: Context,
  target: Target,
  run: (found: Found) => Promise<T>
) {
  const found = await findArtifact(api, context, target);

  return found ? run(found) : missing(target.id);
}

export function withOwnArtifact<T>(
  api: ToolExecutionApi,
  context: Context,
  target: Target,
  run: (found: Found) => Promise<T>
) {
  return withArtifact(api, context, target, async (found) =>
    found.ownerId === (await requirePayer(api.conversationId))
      ? run(found)
      : foreign(found.title)
  );
}
