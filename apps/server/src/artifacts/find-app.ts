import type { Context } from '@earendil-works/chord/context';
import type { ToolExecutionApi } from '@earendil-works/pi-durable';
import { ArtifactsDoc, int, opt } from '@lab/harness';

import { harness } from '../core/harness';
import { toConversationId } from '../core/ids';
import { appChat } from './reach';

export const chatParameter = opt(
  int({
    description:
      'The chat the artifact is in, from artifact_list. Defaults to this chat.',
    minimum: 1,
  })
);

export async function findArtifact(
  api: ToolExecutionApi,
  context: Context,
  { chat, id }: { chat?: number; id: string }
) {
  const place = await appChat(
    api.conversationId,
    id,
    chat === undefined ? undefined : toConversationId(chat)
  );

  const doc =
    place && (await harness().snapshot(ArtifactsDoc, place.id, context));

  const artifact = doc?.artifacts[id];

  return place && artifact && { ...place, artifact, title: artifact.title };
}
