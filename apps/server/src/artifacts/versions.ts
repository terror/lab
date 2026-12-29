import { BACKGROUND_CONTEXT } from '@earendil-works/chord/context';
import type { Conversation } from '@earendil-works/pi-durable';
import { artifactVersions, changeArtifact } from '@lab/harness';

export function versionsOf(conversation: Conversation, artifactId: string) {
  return conversation.commit(
    (tx) => artifactVersions(tx, conversation.id, artifactId),
    BACKGROUND_CONTEXT
  );
}

export async function restoreVersion(
  conversation: Conversation,
  artifactId: string,
  version: number
) {
  const versions = await versionsOf(conversation, artifactId);

  const restored = versions.find((item) => item.version === version);

  return (
    restored &&
    conversation.commit(
      (tx) => changeArtifact(tx, conversation.id, artifactId, () => restored),
      BACKGROUND_CONTEXT
    )
  );
}
