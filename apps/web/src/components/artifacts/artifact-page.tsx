import { useParams } from '@tanstack/react-router';

import { AppView } from './app-view';

export function ArtifactPage() {
  const { artifactId, conversationId } = useParams({
    from: '/chat/apps/$conversationId/$artifactId',
  });

  return (
    <AppView
      key={`${conversationId}:${artifactId}`}
      artifactId={artifactId}
      conversationId={conversationId}
    />
  );
}
