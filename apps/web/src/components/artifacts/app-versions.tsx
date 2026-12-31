import { VersionMenu } from '@/components/shared/version-menu';
import { useArtifactVersions } from '@/lib/data/artifacts';
import { useState } from 'react';

export function AppVersionMenu({
  artifactId,
  conversationId,
  from,
  onSelect,
  shown,
  version,
}: {
  artifactId: string;
  conversationId: number;
  from: number;
  onSelect: (version: number) => void;
  shown: number;
  version: number;
}) {
  const [open, setOpen] = useState(false);
  const versions = useArtifactVersions(conversationId, artifactId, open);

  if (version < 2) {
    return undefined;
  }

  return (
    <VersionMenu
      from={from}
      onOpenChange={setOpen}
      onRetry={versions.isLoadingError ? versions.refetch : undefined}
      onSelect={onSelect}
      shown={shown}
      versions={versions.data}
    />
  );
}
