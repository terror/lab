import { BACKGROUND_CONTEXT } from '@earendil-works/chord/context';
import type { ConversationId } from '@earendil-works/pi-durable';
import { ArtifactsDoc } from '@lab/harness';

import { harness } from '../core/harness';

export async function readArtifact(
  conversationId: ConversationId,
  artifactId: string,
  context = BACKGROUND_CONTEXT
) {
  const doc = await harness().snapshot(ArtifactsDoc, conversationId, context);

  return doc?.artifacts[artifactId];
}
