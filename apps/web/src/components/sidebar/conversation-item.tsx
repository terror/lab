import { useTraceMenu } from '@/components/chat/chat-trace';
import { useSharedMenu } from '@/components/chat/shared-menu';
import { useChatActions } from '@/components/sidebar/chat-actions';
import {
  ChatMenuItems,
  contextParts,
  dropdownParts,
} from '@/components/sidebar/chat-menu';
import { RenameInput, useRenaming } from '@/components/sidebar/chat-rename';
import {
  MotionSidebarRow,
  rowAction,
  useRowPresence,
} from '@/components/sidebar/sidebar-row';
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
import { useNewTitle } from '@/lib/data/chat-title';
import { activityLabels, chatActivity } from '@/lib/data/chats';
import { useHandoff } from '@/lib/feel/handoff';
import { useMoment } from '@/lib/feel/moment';
import { stagger } from '@/lib/feel/motion';
import { cn } from '@/lib/utils';
import { conversationTitle } from '@lab/protocol/chats';
import { Link } from '@tanstack/react-router';
import { Ellipsis } from 'lucide-react';
import {
  type CSSProperties,
  Fragment,
  type ReactNode,
  memo,
  useRef,
} from 'react';

export const indicators: Record<
  ReturnType<typeof chatActivity>,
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
    id: number;
    owned: boolean;
    pinned: boolean;
    projectId: number | null;
    running: boolean;
    shared: boolean;
    title: string | null;
    unread: boolean;
    waiting: boolean;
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

  const current = chatActivity(conversation, selected);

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
        style={
          {
            '--live-mark-delay': `${handoff.order * stagger}s`,
          } as CSSProperties
        }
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
