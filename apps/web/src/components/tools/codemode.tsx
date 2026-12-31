import { StatusIcon } from '@/components/ui/status-icon';
import { Code } from 'lucide-react';

import { counted, parse, text } from './format';
import { Block } from './previews';
import type { CallStatus, ToolRenderers, ToolView, TypedView } from './types';

const statuses = {
  cancelled: 'stopped',
  error: 'failed',
  ok: 'done',
  running: 'running',
} as const;

type NestedTitle = (name: string, view: ToolView, status: CallStatus) => string;

function Script({
  args,
  callId,
  details,
  nestedTitle,
  output,
}: TypedView<'codemode'> & { nestedTitle: NestedTitle }) {
  const calls = details?.calls ?? [];

  return (
    <>
      {calls.length > 0 && (
        <ul className='flex flex-col gap-1 text-sm text-muted-foreground'>
          {calls.map((call) => {
            const status = statuses[call.status];

            const nestedId = `${callId}/c${call.id}`;

            const approval = details?.approvals?.find(
              (asked) => asked.callId === nestedId
            );

            const view = {
              active: status === 'running',
              args: parse(call.args),
              callId: nestedId,
              details: approval && { approval },
              history: [],
              output: '',
            };

            return (
              <li key={call.id} className='flex items-center gap-2'>
                <span className='flex size-4 shrink-0 items-center justify-center'>
                  <StatusIcon status={status} />
                </span>
                {nestedTitle(call.name, view, status)}
                {status === 'stopped' && ' · Stopped'}
              </li>
            );
          })}
        </ul>
      )}
      {text(args.code) && <Block label='Script'>{String(args.code)}</Block>}
      <Block label='Result'>{output || 'No output'}</Block>
    </>
  );
}

export const codemodeRenderers = (nestedTitle: NestedTitle) =>
  ({
    codemode: {
      preview: (view) => <Script {...view} nestedTitle={nestedTitle} />,
      icon: Code,
      summary: ({ details }) =>
        counted(details?.calls?.length || undefined, 'tool call'),
      title: ({ active }) => (active ? 'Running a script' : 'Ran a script'),
      work: 'running',
    },
  }) satisfies Partial<ToolRenderers>;
