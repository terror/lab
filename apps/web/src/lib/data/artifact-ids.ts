import { ARTIFACT_ID_CHARACTERS } from '@lab/protocol/details';
import { notFound } from '@tanstack/react-router';

export const artifactIds = new RegExp(`^${ARTIFACT_ID_CHARACTERS}+$`);

export function artifactIdParam(value: string) {
  if (!artifactIds.test(value)) {
    throw notFound();
  }

  return value;
}

export function appSeed(conversationId: number, artifactId: string) {
  return `app:${conversationId}:${artifactId}` as const;
}
