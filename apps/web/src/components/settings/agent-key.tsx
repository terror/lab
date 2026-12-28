import { SettingRow } from '@/components/settings/setting-row';
import { ConfirmDialog } from '@/components/shared/confirm-dialog';
import { CopyAction } from '@/components/shared/copy-action';
import { CompactLoadError } from '@/components/shared/load-error';
import { Button } from '@/components/ui/button';
import {
  agentKeyQueryOptions,
  useCreateAgentKey,
  useDeleteAgentKey,
} from '@/lib/data/agent-key';
import { shortDate } from '@/lib/format';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';

type SavedKey = { createdAt: string; usedAt: string | null };

function describe(saved: SavedKey | null | undefined) {
  if (!saved) {
    return 'Let a coding agent read your chats and their traces.';
  }

  return saved.usedAt
    ? `Last used ${shortDate(saved.usedAt)}.`
    : `Created ${shortDate(saved.createdAt)}. Not used yet.`;
}

function Command({ secret }: { secret: string }) {
  const command = `claude mcp add --scope user --transport http lab ${window.location.origin}/api/mcp --header "Authorization: Bearer ${secret}"`;

  return (
    <li className='flex flex-col gap-2 py-1.5 text-sm'>
      <span className='text-muted-foreground'>
        Run this to connect Claude Code. You’ll only see the key once.
      </span>
      <div className='flex items-start gap-2 rounded-card bg-muted p-3'>
        <code className='min-w-0 flex-1 font-mono text-xs wrap-anywhere'>
          {command}
        </code>
        <CopyAction size='icon-sm' text={command} />
      </div>
    </li>
  );
}

export function AgentKey() {
  const query = useQuery(agentKeyQueryOptions);
  const create = useCreateAgentKey();
  const remove = useDeleteAgentKey(create.reset);
  const [confirming, setConfirming] = useState(false);

  if (query.isLoadingError) {
    return (
      <CompactLoadError onRetry={() => query.refetch()} subject='your key' />
    );
  }

  const saved = query.data?.key;

  const pending = query.isPending || create.isPending || remove.isPending;

  return (
    <>
      <SettingRow
        control={
          <Button
            disabled={pending}
            onClick={() => (saved ? setConfirming(true) : create.mutate())}
            size='sm'
            variant='outline'
          >
            {saved ? 'Delete key' : 'Create key'}
          </Button>
        }
        description={describe(saved)}
        label='Coding agents'
      />
      {create.data && <Command secret={create.data.key} />}
      <ConfirmDialog
        action='Delete key'
        description='Coding agents that use it will lose access to Lab. This can’t be undone.'
        onConfirm={() => remove.mutate()}
        onOpenChange={setConfirming}
        open={confirming}
        title='Delete your key?'
      />
    </>
  );
}
