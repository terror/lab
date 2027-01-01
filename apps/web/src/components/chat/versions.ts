import type { Row } from '@/lib/chat/rows';
import { type Fork, useBranch } from '@/lib/data/branches';
import { useConversationSummary } from '@/lib/data/conversations';
import { useMemo } from 'react';

export type Versions = { chats: readonly number[]; index: number };

function versionRows(
  rows: readonly Row[],
  forks: readonly Fork[],
  current: number
) {
  const placed = new Map<Row, Versions>();

  for (const { after, chats } of forks) {
    const index = rows.findIndex(
      (row) =>
        row.kind !== 'checks' && 'entryId' in row && row.entryId > (after ?? 0)
    );

    const row = rows[index];
    const previous = rows[index - 1];

    if (row && previous?.kind !== 'earlier' && previous?.kind !== 'gap') {
      placed.set(row, { chats, index: chats.indexOf(current) });
    }
  }

  return placed;
}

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

  const branches = summary.data?.shared ? undefined : branching;

  const onFork = summary.data?.temporary ? undefined : branches;

  const onBranch = running ? undefined : branches;

  const retried =
    branch.isPending && branch.variables.kind === 'retry'
      ? branch.variables.entryId
      : undefined;

  return { onBranch, onFork, retried, versions };
}
