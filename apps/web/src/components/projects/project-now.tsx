import { Ask, RunRow, UnreadRow } from '@/components/asks/chat-now';
import { SectionHeading } from '@/components/ui/section-heading';
import { useUnreadChats } from '@/lib/data/conversations';
import { listedActivity } from '@lab/protocol/activity';
import { conversationTitle } from '@lab/protocol/chats';
import { Link } from '@tanstack/react-router';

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

export function useProjectActivity(projectId: number) {
  const { chats, runs, waiting } = useProjectNow(projectId);

  return listedActivity({
    running: runs.length > 0,
    unread: chats.length > 0,
    waiting: waiting.length > 0,
  });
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
        {chats.map((chat) => (
          <UnreadRow key={chat.id} chat={chat} />
        ))}
        {runs.map((run) => (
          <RunRow key={run.id} run={run} />
        ))}
      </ul>
    </section>
  );
}
