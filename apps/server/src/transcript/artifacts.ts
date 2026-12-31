import { BACKGROUND_CONTEXT } from '@earendil-works/chord/context';
import { ArtifactsDoc } from '@lab/harness';

import { harness } from '../core/harness';
import type { AppPlace } from '../core/records';

export async function readArtifact(
  { artifactId, conversationId }: AppPlace,
  context = BACKGROUND_CONTEXT
) {
  const doc = await harness().snapshot(ArtifactsDoc, conversationId, context);

  return doc?.artifacts[artifactId];
}
