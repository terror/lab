import { ChatMenuItems, dropdownParts } from '@/components/chats/chat-menu';
import { useChatOptions } from '@/components/chats/chat-options';
import { RenameInput } from '@/components/chats/chat-rename';
import { ProjectFlask } from '@/components/projects/project-flask';
import { AvatarGroup, AvatarGroupCount } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { IconButton } from '@/components/ui/icon-button';
import { UserAvatar } from '@/components/ui/user-avatar';
import { type Speaker, speakersIn } from '@/lib/chat/speakers';
import { useChatTitle } from '@/lib/data/chat-title';
import { useConversationSummary } from '@/lib/data/conversations';
import { usePresence } from '@/lib/data/presence';
import { useProject } from '@/lib/data/projects';
import { sendCommand } from '@/lib/desktop/native';
import { cn } from '@/lib/utils';
import { conversationTitle } from '@lab/protocol/chats';
import { Link } from '@tanstack/react-router';
import { ChevronRight, Ellipsis } from 'lucide-react';
import { memo, useRef } from 'react';

function ProjectCrumb({ id }: { id: number }) {
  const project = useProject(id);

  if (!project.data) {
    return null;
  }

  return (
    <>
      <Link
        className='flex min-w-0 shrink items-center gap-1.5 rounded-control px-1.5 py-1 text-sm text-muted-foreground transition-colors hover:text-foreground'
        params={{ projectId: id }}
        to='/projects/$projectId'
      >
        <ProjectFlask project={project.data} />
        <span className='truncate'>{project.data.name}</span>
      </Link>
      <ChevronRight
        aria-hidden='true'
        className='size-3.5 shrink-0 text-muted-foreground'
      />
    </>
  );
}

const FACES = 4;

function PeopleButton({
  onClick,
  people,
}: {
  onClick: (() => void) | undefined;
  people: Speaker[];
}) {
  const presenceOf = usePresence();

  return (
    <Button
      aria-label='People in this chat'
      className='ml-auto rounded-full px-1'
      onClick={onClick}
      size='sm'
      variant='ghost'
    >
      <AvatarGroup className='-space-x-1'>
        {people.slice(0, FACES).map((person) => (
          <UserAvatar
            key={person.id}
            className='size-6'
            presence={presenceOf(person.id)}
            tone={person.tone?.wash}
            user={person}
          />
        ))}
        {people.length > FACES && (
          <AvatarGroupCount className='size-6 text-xs'>
            +{people.length - FACES}
          </AvatarGroupCount>
        )}
      </AvatarGroup>
    </Button>
  );
}

function useChatHeader(id: number) {
  const summary = useConversationSummary(id);

  const trigger = useRef<HTMLButtonElement>(null);

  const known = useChatTitle(id);

  const people = summary.data?.shared;

  const projectId = summary.data?.projectId ?? null;

  const options = useChatOptions(
    {
      id,
      owned: summary.data?.owned,
      pinned: summary.data?.pinned ?? false,
      projectId,
      shared: Boolean(people),
    },
    trigger,
    { listed: false }
  );

  return {
    known,
    options,
    people,
    projectId,
    title: conversationTitle(known),
    trigger,
    unavailable: summary.data === null,
  };
}

const renameLook = 'h-8 bg-muted py-1 font-medium text-foreground';

function ChatOptions({
  align,
  header: { options, title, trigger },
  size,
}: {
  align: 'end' | 'start';
  header: ReturnType<typeof useChatHeader>;
  size: 'icon' | 'icon-sm';
}) {
  const finding = useRef(false);

  const onCloseAutoFocus = (event: Event) => {
    if (finding.current) {
      finding.current = false;
      event.preventDefault();
      sendCommand('find');
    } else {
      options.onCloseAutoFocus(event);
    }
  };

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <IconButton
          label={`Options for ${title}`}
          ref={trigger}
          size={size}
          tip='Options'
        >
          <Ellipsis aria-hidden='true' />
        </IconButton>
      </DropdownMenuTrigger>
      <DropdownMenuContent align={align} onCloseAutoFocus={onCloseAutoFocus}>
        <ChatMenuItems
          {...options.items}
          onFind={() => {
            finding.current = true;
          }}
          parts={dropdownParts}
        />
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function MobileChatHeader({ id }: { id: number }) {
  const header = useChatHeader(id);

  const { known, options, title, unavailable } = header;

  return (
    <>
      {options.renaming ? (
        <RenameInput
          {...options.renaming}
          className={cn(renameLook, 'min-w-0 flex-1 text-center')}
          initial={title}
        />
      ) : (
        <span className='min-w-0 flex-1 truncate text-center text-sm font-medium'>
          {known === undefined ? 'Lab' : title}
        </span>
      )}
      {!unavailable && <ChatOptions align='end' header={header} size='icon' />}
      {options.dialogs}
    </>
  );
}

export const ChatHeader = memo(function ChatHeader({ id }: { id: number }) {
  const header = useChatHeader(id);

  const { known, options, people, projectId, title } = header;

  return (
    <header className='hidden h-12 shrink-0 items-center gap-1 px-3 md:flex'>
      {projectId !== null && <ProjectCrumb id={projectId} />}
      {options.renaming ? (
        <RenameInput
          {...options.renaming}
          className={cn(renameLook, 'max-w-md')}
          initial={title}
        />
      ) : (
        <h1
          className={cn(
            'min-w-0 truncate px-1.5 text-sm font-medium',
            known === null && 'text-muted-foreground'
          )}
        >
          {known !== undefined && title}
        </h1>
      )}
      <ChatOptions align='start' header={header} size='icon-sm' />
      {people && (
        <PeopleButton onClick={options.onPeople} people={speakersIn(people)} />
      )}
      {options.dialogs}
    </header>
  );
});
