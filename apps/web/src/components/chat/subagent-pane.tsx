import type { Pane } from '@/components/chat/chat-split';
import { PaneStepper } from '@/components/chat/pane-stepper';
import { SubagentThread } from '@/components/chat/subagent-thread';
import type { useTranscript } from '@/components/chat/transcript-state';
import { states } from '@/components/shared/subagent-card';
import { laneState, type Subagent } from '@/components/tools/delegate';
import { IconButton } from '@/components/ui/icon-button';
import { StatusIcon } from '@/components/ui/status-icon';
import type { Progress, Results } from '@/lib/chat/tool-results';
import { cn } from '@/lib/utils';
import { readDetails } from '@lab/protocol/details';
import { Lock, X } from 'lucide-react';
import type { ReactNode } from 'react';

type Lanes = { active: boolean; lanes: Subagent[] };

const footers = {
  done: 'Read-only. Lab has this subagent’s report.',
  failed: 'Read-only. No report reached Lab.',
  running: 'Read-only. Lab reads this subagent’s report when it finishes.',
  stopped: 'Read-only. This subagent stopped before it reported.',
};

function holding(
  agent: number,
  calls: Iterable<{ details?: unknown }>
): Subagent[] | undefined {
  return [...calls]
    .map(({ details }) => readDetails('delegate', details)?.subagents)
    .find((lanes) => lanes?.some(({ id }) => id === agent));
}

function lanesOf(agent: number, results: Results, progress: Progress): Lanes {
  const settled = holding(agent, results.values());

  if (settled) {
    return { active: false, lanes: settled };
  }

  return { active: true, lanes: holding(agent, progress.values()) ?? [] };
}

function SubagentPane({
  agent,
  children,
  lanes: { active, lanes },
  onClose,
  onOpen,
}: {
  agent: number;
  children: ReactNode;
  lanes: Lanes;
  onClose: () => void;
  onOpen: (agent: number) => void;
}) {
  const index = lanes.findIndex(({ id }) => id === agent);

  const lane = lanes[index];

  const state = lane && laneState(lane.status, active);

  return (
    <section
      aria-label='Subagent'
      className='flex h-full min-h-0 flex-col bg-background'
    >
      <header className='flex shrink-0 flex-col border-b py-2 pr-2 pl-4'>
        <div className='flex h-8 items-center gap-2'>
          {state && <StatusIcon status={state} />}
          <h2 className='min-w-0 truncate text-sm font-medium'>
            {lane?.title ?? 'Subagent'}
          </h2>
          <IconButton
            className='ml-auto'
            label='Close'
            onClick={onClose}
            size='icon-sm'
          >
            <X aria-hidden='true' />
          </IconButton>
        </div>
        <div
          className={cn(
            'flex h-7 items-center gap-1 text-xs whitespace-nowrap text-muted-foreground',
            state && 'pl-6'
          )}
        >
          {state && (
            <span className={cn(state === 'failed' && 'text-destructive')}>
              {states[state].label}
            </span>
          )}
          <span className='truncate'>{state && '· '}Subagent of this chat</span>
          <PaneStepper
            count={lanes.length}
            index={index}
            name='subagent'
            onStep={(next) => {
              const opened = lanes[next]?.id;

              if (opened !== undefined) {
                onOpen(opened);
              }
            }}
          />
        </div>
      </header>
      <div className='flex min-h-0 flex-1 flex-col'>{children}</div>
      <footer className='flex shrink-0 items-center gap-2 border-t px-4 py-3 text-xs text-muted-foreground'>
        <Lock aria-hidden='true' className='size-3.5 shrink-0' />
        {state ? footers[state] : 'Read-only.'}
      </footer>
    </section>
  );
}

export function subagentPane({
  agent,
  id,
  onAgent,
  transcript: { progress, results },
}: {
  agent: number | undefined;
  id: number;
  onAgent: ((agent: number | undefined) => void) | undefined;
  transcript: ReturnType<typeof useTranscript>;
}): Pane | undefined {
  if (agent === undefined || !onAgent) {
    return undefined;
  }

  const close = () => onAgent(undefined);

  return {
    content: (
      <SubagentPane
        agent={agent}
        lanes={lanesOf(agent, results, progress)}
        onClose={close}
        onOpen={onAgent}
      >
        <SubagentThread key={agent} agent={agent} id={id} />
      </SubagentPane>
    ),
    description: 'A read-only view of this subagent’s work',
    onClose: close,
    title: 'Subagent',
  };
}
