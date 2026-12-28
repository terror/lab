import { SettingRow } from '@/components/settings/setting-row';
import { ConfirmDialog } from '@/components/shared/confirm-dialog';
import { CopyAction } from '@/components/shared/copy-action';
import { CompactLoadError } from '@/components/shared/load-error';
import { Button } from '@/components/ui/button';
import { SectionHeading } from '@/components/ui/section-heading';
import {
  type Agent,
  agentName,
  agentsQueryOptions,
  useDisconnectAgent,
} from '@/lib/data/agents';
import { shortDate } from '@/lib/format';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';

function AgentRow({ agent }: { agent: Agent }) {
  const [confirming, setConfirming] = useState(false);
  const disconnect = useDisconnectAgent();

  const name = agentName(agent.name);

  return (
    <>
      <SettingRow
        control={
          <Button
            aria-label={`Disconnect ${name}`}
            disabled={disconnect.isPending}
            onClick={() => setConfirming(true)}
            size='sm'
            variant='outline'
          >
            Disconnect
          </Button>
        }
        description={`Last used ${shortDate(agent.usedAt ?? agent.connectedAt)}`}
        label={name}
      />
      <ConfirmDialog
        action='Disconnect'
        description='It will lose access to Lab right away. You can connect it again.'
        onConfirm={() => disconnect.mutate(agent)}
        onOpenChange={setConfirming}
        open={confirming}
        title={`Disconnect ${name}?`}
      />
    </>
  );
}

export function Agents() {
  const query = useQuery(agentsQueryOptions);

  const command = `claude mcp add --scope user --transport http lab ${window.location.origin}/api/mcp && claude mcp login lab`;

  return (
    <section className='flex flex-col gap-2'>
      <SectionHeading>Coding agents</SectionHeading>
      <p className='text-sm text-muted-foreground'>
        Let a coding agent read your chats and their traces. Run this to connect
        Claude Code, or add the address to another agent.
      </p>
      <div className='flex items-start gap-2 rounded-card bg-muted p-3'>
        <code className='min-w-0 flex-1 font-mono text-xs wrap-anywhere'>
          {command}
        </code>
        <CopyAction size='icon-sm' text={command} />
      </div>
      {query.isLoadingError && (
        <CompactLoadError
          onRetry={() => query.refetch()}
          subject='your coding agents'
        />
      )}
      <ul className='flex flex-col gap-0.5'>
        {query.data?.agents.map((agent) => (
          <AgentRow key={agent.id} agent={agent} />
        ))}
      </ul>
    </section>
  );
}
