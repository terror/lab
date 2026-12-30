import { useChatActions } from '@/components/chats/chat-actions';
import {
  ChatMenuItems,
  contextParts,
  dropdownParts,
} from '@/components/chats/chat-menu';
import { RenameInput, useRenaming } from '@/components/chats/chat-rename';
import { useTraceMenu } from '@/components/chats/chat-trace';
import { useSharedMenu } from '@/components/chats/shared-menu';
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuTrigger,
} from '@/components/ui/context-menu';
import { Dot } from '@/components/ui/dot';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { LiveMark } from '@/components/ui/live-mark';
import {
  MotionSidebarRow,
  rowAction,
  useRowPresence,
} from '@/components/ui/sidebar-row';
import { useNewTitle } from '@/lib/data/chat-title';
import { activityLabels } from '@/lib/data/chats';
import { useHandoff } from '@/lib/feel/handoff';
import { useMoment } from '@/lib/feel/moment';
import { stagger } from '@/lib/feel/motion';
import { cn } from '@/lib/utils';
import type { ListedActivity } from '@lab/protocol/activity';
import { conversationTitle } from '@lab/protocol/chats';
import { Link } from '@tanstack/react-router';
import { Ellipsis } from 'lucide-react';
import { Fragment, type ReactNode, memo, useRef } from 'react';

export const indicators: Record<
  ListedActivity,
  { attention: boolean; mark: ReactNode } | undefined
> = {
  idle: undefined,
  running: {
    attention: false,
    mark: <LiveMark className='size-3.5' state='thinking' />,
  },
  unread: { attention: true, mark: <Dot tone='attention' /> },
  waiting: { attention: true, mark: <Dot tone='attention' /> },
};

function Title({ arrived, title }: { arrived: boolean; title: string }) {
  if (!arrived) {
    return <span className='truncate'>{title}</span>;
  }

  return (
    <span className='truncate'>
      {title.split(' ').map((word, index) => (
        <Fragment key={index}>
          {index > 0 && ' '}
          <span
            className='motion-safe:animate-word-in'
            style={{ animationDelay: `${Math.min(index, 5) * stagger}s` }}
          >
            {word}
          </span>
        </Fragment>
      ))}
    </span>
  );
}

export const ConversationItem = memo(function ConversationItem({
  conversation,
  onSelect,
  selected,
}: {
  conversation: {
    activity: ListedActivity;
    id: number;
    owned: boolean;
    pinned: boolean;
    projectId: number | null;
    shared: boolean;
    title: string | null;
  };
  onSelect?: () => void;
  selected: boolean;
}) {
  const presence = useRowPresence();
  const options = useRef<HTMLButtonElement>(null);
  const renaming = useRenaming(options);
  const actions = useChatActions(conversation, options);
  const shared = useSharedMenu(conversation);
  const trace = useTraceMenu(conversation);

  const { activity } = conversation;

  const current = selected && activity === 'unread' ? 'idle' : activity;

  const handoff = useHandoff(current);

  const known = useNewTitle(conversation.id) ?? conversation.title;

  const arrived = useMoment('row.title', { when: known !== null }).on;

  const title = conversationTitle(known);

  if (renaming.editing) {
    return (
      <li>
        <RenameInput
          initial={title}
          onCancel={renaming.stop}
          onSubmit={(value) => {
            renaming.stop();
            actions.rename(value);
          }}
        />
      </li>
    );
  }

  const indicator = indicators[current];

  const closed = (event: Event) => {
    renaming.onCloseAutoFocus(event);
    actions.closed(event);
  };

  const mark =
    handoff.mark === undefined ? (
      indicator?.mark
    ) : (
      <LiveMark
        className='size-3.5'
        state={handoff.mark}
        style={{
          '--live-mark-delay': `${handoff.order * stagger}s`,
        }}
      />
    );

  return (
    <>
      <ContextMenu>
        <ContextMenuTrigger asChild>
          <MotionSidebarRow
            {...presence}
            actions={
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <button
                    aria-label={`Options for ${title}`}
                    className={rowAction}
                    ref={options}
                    type='button'
                  >
                    <Ellipsis aria-hidden='true' />
                  </button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align='start' onCloseAutoFocus={closed}>
                  <ChatMenuItems
                    {...actions.menu}
                    {...shared.items}
                    {...trace.items}
                    onRename={renaming.start}
                    parts={dropdownParts}
                  />
                </DropdownMenuContent>
              </DropdownMenu>
            }
            asChild
            className={cn(
              arrived && 'animate-title-wash',
              indicator?.attention && 'font-medium'
            )}
            selected={selected}
            status={mark}
          >
            <Link
              aria-current={selected ? 'page' : undefined}
              onClick={onSelect}
              params={{ id: conversation.id }}
              to='/c/$id'
            >
              <Title arrived={arrived} title={title} />
              {indicator && (
                <span className='sr-only'>{activityLabels[current]}</span>
              )}
            </Link>
          </MotionSidebarRow>
        </ContextMenuTrigger>
        <ContextMenuContent onCloseAutoFocus={closed}>
          <ChatMenuItems
            {...actions.menu}
            {...shared.items}
            {...trace.items}
            onRename={renaming.start}
            parts={contextParts}
          />
        </ContextMenuContent>
      </ContextMenu>
      {shared.dialogs}
      {trace.sheet}
    </>
  );
});
