import {
  ChatMenuItems,
  contextParts,
  dropdownParts,
} from '@/components/chats/chat-menu';
import { useChatOptions } from '@/components/chats/chat-options';
import { RenameInput } from '@/components/chats/chat-rename';
import { CHAT_ROW, useSelectableChat } from '@/components/chats/chat-selection';
import { ArrivingWords } from '@/components/ui/arriving-words';
import { CheckboxRow } from '@/components/ui/checkbox';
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
import { type ReactNode, memo, useRef } from 'react';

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

export function ActivityWords({ activity }: { activity: ListedActivity }) {
  return (
    <span
      className={
        activity === 'waiting'
          ? 'ml-auto shrink-0 text-xs font-medium text-status-attention-ink'
          : 'sr-only'
      }
    >
      {activityLabels[activity]}
    </span>
  );
}

export const ConversationItem = memo(function ConversationItem({
  conversation,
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
  selected: boolean;
}) {
  const presence = useRowPresence();
  const trigger = useRef<HTMLButtonElement>(null);

  const { checked, choosing, onChoose, onToggle } =
    useSelectableChat(conversation);

  const options = useChatOptions(conversation, trigger, {
    listed: true,
    onChoose,
  });

  const { activity } = conversation;

  const current = selected && activity === 'unread' ? 'idle' : activity;

  const handoff = useHandoff(current);

  const known = useNewTitle(conversation.id) ?? conversation.title;

  const arrived = useMoment('row.title', { when: known !== null }).on;

  const title = conversationTitle(known);

  if (options.renaming) {
    return (
      <li>
        <RenameInput {...options.renaming} initial={title} />
      </li>
    );
  }

  const indicator = indicators[current];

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

  const words = (
    <>
      <span className='truncate'>
        {arrived ? <ArrivingWords text={title} /> : title}
      </span>
      {indicator && <ActivityWords activity={current} />}
    </>
  );

  return (
    <>
      <ContextMenu>
        <ContextMenuTrigger asChild disabled={choosing}>
          <MotionSidebarRow
            {...presence}
            actions={
              choosing ? undefined : (
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <button
                      aria-label={`Options for ${title}`}
                      className={rowAction}
                      ref={trigger}
                      type='button'
                    >
                      <Ellipsis aria-hidden='true' />
                    </button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent
                    align='start'
                    onCloseAutoFocus={options.onCloseAutoFocus}
                  >
                    <ChatMenuItems {...options.items} parts={dropdownParts} />
                  </DropdownMenuContent>
                </DropdownMenu>
              )
            }
            asChild
            className={cn(
              arrived && 'animate-title-wash',
              indicator?.attention && 'font-medium'
            )}
            selected={choosing ? checked : selected}
            status={mark}
          >
            {choosing ? (
              <CheckboxRow
                {...{ [CHAT_ROW]: conversation.id }}
                checked={checked}
                onClick={onToggle}
              >
                {words}
              </CheckboxRow>
            ) : (
              <Link
                {...{ [CHAT_ROW]: conversation.id }}
                aria-current={selected ? 'page' : undefined}
                params={{ id: conversation.id }}
                to='/c/$id'
              >
                {words}
              </Link>
            )}
          </MotionSidebarRow>
        </ContextMenuTrigger>
        <ContextMenuContent onCloseAutoFocus={options.onCloseAutoFocus}>
          <ChatMenuItems {...options.items} parts={contextParts} />
        </ContextMenuContent>
      </ContextMenu>
      {options.dialogs}
    </>
  );
});
