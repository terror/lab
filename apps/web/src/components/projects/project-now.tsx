import { ApprovalCard } from '@/components/asks/approval-card';
import { QuestionCard } from '@/components/asks/question-card';
import { Dot } from '@/components/ui/dot';
import { ListRow } from '@/components/ui/list-row';
import { LiveMark } from '@/components/ui/live-mark';
import { SectionHeading } from '@/components/ui/section-heading';
import { type UnreadChats, useUnreadChats } from '@/lib/data/conversations';
import { activityLabels, conversationTitle } from '@lab/client/chats';
import { Link } from '@tanstack/react-router';
import type { ReactNode } from 'react';

export function useProjectNow(projectId: number) {
  const { data } = useUnreadChats();

  const inProject = (chat: { projectId: number | null }) =>
    chat.projectId === projectId;

  return {
    chats: data?.chats.filter(inProject) ?? [],
    runs: data?.runs.filter(inProject) ?? [],
    waiting: data?.waiting.filter(inProject) ?? [],
  };
}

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

function Ask({ ask, id }: Pick<UnreadChats['waiting'][number], 'ask' | 'id'>) {
  if (ask?.kind === 'question') {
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
  }

  return ask ? (
    <ApprovalCard
      active
      approval={ask}
      callId={ask.callId}
      conversationId={id}
    />
  ) : null;
}

export function ProjectNow({ id: projectId }: { id: number }) {
  const { chats, runs, waiting } = useProjectNow(projectId);

  if (chats.length + runs.length + waiting.length === 0) {
    return null;
  }

  return (
    <section className='flex flex-col gap-2'>
      <SectionHeading>Now</SectionHeading>
      <ul className='flex flex-col gap-3'>
        {waiting.map(({ ask, id, title }) => (
          <li key={id} className='flex flex-col gap-2'>
            <Link
              className='self-start text-sm font-medium underline-offset-4 hover:underline'
              params={{ id }}
              to='/c/$id'
            >
              {conversationTitle(title)}
            </Link>
            <Ask key={ask?.callId} ask={ask} id={id} />
          </li>
        ))}
      </ul>
      <ul className='flex flex-col gap-0.5'>
        {chats.map(({ id, preview, title }) => (
          <NowRow
            key={id}
            detail={preview}
            id={id}
            label={activityLabels.unread}
            mark={<Dot tone='attention' />}
            title={title}
          />
        ))}
        {runs.map(({ id, step, title }) => (
          <NowRow
            key={id}
            detail={step?.label ?? ''}
            id={id}
            label={activityLabels.running}
            mark={<LiveMark className='size-4' state='thinking' />}
            title={title}
          />
        ))}
      </ul>
    </section>
  );
}
