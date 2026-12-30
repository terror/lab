import { SubagentCard, SubagentLine } from '@/components/shared/subagent-card';
import { PreviewCode, PreviewPassage } from '@/components/tools/previews';
import { Terminal } from '@/components/tools/terminal';
import { StatusIcon } from '@/components/ui/status-icon';
import {
  TraceCollapsible,
  TraceCollapsibleContent,
  TraceCollapsibleTrigger,
  TraceIcon,
  TraceLine,
  TraceTitle,
} from '@/components/ui/trace';
import { useState } from 'react';

import type { Step, StepBody } from './tasks';

function Body({ body }: { body: StepBody }) {
  if (body.kind === 'terminal') {
    return <Terminal command={body.command} output={body.output} />;
  }

  return body.kind === 'code' ? (
    <PreviewCode>{body.text}</PreviewCode>
  ) : (
    <PreviewPassage>{body.text}</PreviewPassage>
  );
}

export function StepLine({
  running,
  summary,
  title,
}: {
  running: boolean;
  summary?: string;
  title: string;
}) {
  return (
    <TraceLine className='h-6.5' status={running ? 'running' : undefined}>
      <TraceIcon>
        <StatusIcon status={running ? 'running' : 'done'} />
      </TraceIcon>
      <TraceTitle>{title}</TraceTitle>
      {summary && (
        <span className='shrink-0 text-muted-foreground'>· {summary}</span>
      )}
    </TraceLine>
  );
}

export function RunStep({
  running,
  step: { active, body, done, summary },
}: {
  running: boolean;
  step: Step;
}) {
  if (running || !body) {
    return <StepLine running={running} title={running ? active : done} />;
  }

  return (
    <TraceCollapsible>
      <TraceCollapsibleTrigger>
        <StepLine running={false} summary={summary} title={done} />
      </TraceCollapsibleTrigger>
      <TraceCollapsibleContent className='mt-1.5 mb-2 ml-0 border-l-0 pl-0'>
        <Body body={body} />
      </TraceCollapsibleContent>
    </TraceCollapsible>
  );
}

export function Subagents({
  list,
  reported,
}: {
  list: NonNullable<Step['subagents']>;
  reported: number;
}) {
  const [open, setOpen] = useState(true);

  return (
    <SubagentCard
      done={Math.min(reported, list.length)}
      onOpenChange={setOpen}
      open={open}
      total={list.length}
    >
      {list.map(({ rank, report, title }, index) => (
        <li key={title} className='flex min-w-0 flex-col'>
          {rank < reported ? (
            <TraceCollapsible>
              <TraceCollapsibleTrigger>
                <SubagentLine index={index} state='done' title={title} />
              </TraceCollapsibleTrigger>
              <TraceCollapsibleContent className='text-foreground/80'>
                <p className='text-sm/relaxed'>{report}</p>
              </TraceCollapsibleContent>
            </TraceCollapsible>
          ) : (
            <SubagentLine index={index} state='running' title={title} />
          )}
        </li>
      ))}
    </SubagentCard>
  );
}
