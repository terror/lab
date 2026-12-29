import { ComposerDrop } from '@/components/composer/composer-drop';
import { useParams } from '@tanstack/react-router';

import { AppView } from './app-view';

export function ArtifactPage() {
  const { artifactId, conversationId } = useParams({
    from: '/chat/apps/$conversationId/$artifactId',
  });

  return (
    <ComposerDrop>
      <AppView
        key={`${conversationId}:${artifactId}`}
        artifactId={artifactId}
        conversationId={conversationId}
      />
    </ComposerDrop>
  );
}
