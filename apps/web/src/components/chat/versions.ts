import { type Row, versionRows } from '@/lib/chat/transcript';
import { type Fork, useBranch } from '@/lib/data/branches';
import { useConversationSummary } from '@/lib/data/conversations';
import { useMemo } from 'react';

const noForks: Fork[] = [];

const ignore = () => undefined;

export function useVersions(
  id: number,
  committed: readonly Row[],
  running: boolean
) {
  const summary = useConversationSummary(id);

  const branch = useBranch(id);

  const forks = summary.data?.forks ?? noForks;

  const versions = useMemo(
    () => versionRows(committed, forks, id),
    [committed, forks, id]
  );

  const branching = branch.isPending ? ignore : branch.mutate;

  const onBranch = running || summary.data?.shared ? undefined : branching;

  const retried =
    branch.isPending && branch.variables.kind === 'retry'
      ? branch.variables.entryId
      : undefined;

  return { onBranch, retried, versions };
}
