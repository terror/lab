import { ApprovalCard } from '@/components/asks/approval-card';
import { LocationCard } from '@/components/asks/location-card';
import { QuestionCard } from '@/components/asks/question-card';
import { Dot } from '@/components/ui/dot';
import { ListRow } from '@/components/ui/list-row';
import { LiveMark } from '@/components/ui/live-mark';
import { activityLabels } from '@/lib/data/chats';
import { type UnreadChats, useUnreadChats } from '@/lib/data/conversations';
import { runEndingTitles } from '@lab/protocol/alerts';
import { assertNever } from '@lab/protocol/assert';
import { conversationTitle } from '@lab/protocol/chats';
import { Link } from '@tanstack/react-router';
import type { ReactNode } from 'react';

function NowRow({
  detail,
  id,
  label,
  mark,
  title,
}: {
  detail: string;
  id: number;
  label: string | undefined;
  mark: ReactNode;
  title: string | null;
}) {
  return (
    <ListRow asChild>
      <Link params={{ id }} to='/c/$id'>
        <span className='flex size-4 shrink-0 items-center justify-center'>
          {mark}
        </span>
        <span className='flex min-w-0 flex-col'>
          <span className='truncate font-medium'>
            {conversationTitle(title)}
          </span>
          {detail && (
            <span className='truncate text-muted-foreground'>{detail}</span>
          )}
        </span>
        <span className='sr-only'>{label}</span>
      </Link>
    </ListRow>
  );
}

export function Ask({
  ask,
  id,
}: {
  ask: UnreadChats['waiting'][number]['ask'];
  id: number;
}) {
  if (!ask) {
    return null;
  }

  switch (ask.kind) {
    case 'approval':
      return (
        <ApprovalCard
          active
          approvals={[
            ask,
            ...(ask.others ?? []).map((other) => ({ ...ask, ...other })),
          ]}
          conversationId={id}
        />
      );
    case 'location':
      return (
        <LocationCard
          active
          answer={undefined}
          callId={ask.callId}
          conversationId={id}
        />
      );
    case 'question':
      return (
        <QuestionCard
          active
          answer={undefined}
          callId={ask.callId}
          conversationId={id}
          options={ask.options}
          question={ask.question}
        />
      );
    default:
      return assertNever(ask);
  }
}

export function UnreadRow({
  chat: { failure, id, preview, title },
}: {
  chat: UnreadChats['chats'][number];
}) {
  return (
    <NowRow
      detail={failure ? runEndingTitles[failure] : preview}
      id={id}
      label={activityLabels.unread}
      mark={<Dot tone='attention' />}
      title={title}
    />
  );
}

export function RunRow({
  run: { id, step, title },
}: {
  run: UnreadChats['runs'][number];
}) {
  return (
    <NowRow
      detail={step?.label ?? ''}
      id={id}
      label={activityLabels.running}
      mark={<LiveMark className='size-4' state='thinking' />}
      title={title}
    />
  );
}

export function ChatNow({ id }: { id: number }) {
  const { data } = useUnreadChats();

  const waiting = data?.waiting.find((chat) => chat.id === id);

  if (waiting) {
    return <Ask key={waiting.ask?.callId} ask={waiting.ask} id={id} />;
  }

  const run = data?.runs.find((chat) => chat.id === id);

  if (run) {
    return <RunRow run={run} />;
  }

  const chat = [...(data?.asides ?? []), ...(data?.chats ?? [])].find(
    (unread) => unread.id === id
  );

  return chat && <UnreadRow chat={chat} />;
}
