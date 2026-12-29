import { useTraceMenu } from '@/components/chat/chat-trace';
import { useSharedMenu } from '@/components/chat/shared-menu';
import { type Speaker, speakersIn } from '@/components/chat/speakers';
import { ProjectFlask } from '@/components/projects/project-flask';
import { UserAvatar } from '@/components/sidebar/account-menu';
import { useChatActions } from '@/components/sidebar/chat-actions';
import { ChatMenuItems, dropdownParts } from '@/components/sidebar/chat-menu';
import { RenameInput, useRenaming } from '@/components/sidebar/chat-rename';
import { AvatarGroup, AvatarGroupCount } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { IconButton } from '@/components/ui/icon-button';
import { useChatTitle } from '@/lib/data/chat-title';
import { useConversationSummary } from '@/lib/data/conversations';
import { usePresence } from '@/lib/data/presence';
import { useProject } from '@/lib/data/projects';
import { cn } from '@/lib/utils';
import { conversationTitle } from '@lab/client/chats';
import { Link } from '@tanstack/react-router';
import { ChevronRight, Ellipsis, Pin, UserPlus } from 'lucide-react';
import { useRef } from 'react';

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
  const options = useRef<HTMLButtonElement>(null);
  const renaming = useRenaming(options);

  const projectId = summary.data?.projectId ?? null;

  const actions = useChatActions({
    id,
    pinned: summary.data?.pinned ?? false,
    projectId,
  });

  const people = summary.data?.shared;

  const reader = summary.data?.owned === false;

  const shared = useSharedMenu({
    id,
    owned: summary.data?.owned === true,
    shared: Boolean(people),
  });

  const trace = useTraceMenu({ id, owned: !reader });

  return {
    actions,
    options,
    people,
    projectId,
    reader,
    renaming,
    shared,
    trace,
    unavailable: summary.data === null,
  };
}

type Header = ReturnType<typeof useChatHeader>;

function ChatRename({
  className,
  header: { actions, renaming },
  title,
}: {
  className: string;
  header: Header;
  title: string;
}) {
  return (
    <RenameInput
      className={cn('h-8 bg-muted py-1 font-medium text-foreground', className)}
      initial={title}
      onCancel={renaming.stop}
      onSubmit={(value) => {
        renaming.stop();
        actions.rename(value);
      }}
    />
  );
}

function ChatOptions({
  align,
  header: { actions, options, renaming, shared, trace },
  size,
  title,
}: {
  align: 'end' | 'start';
  header: Header;
  size: 'icon' | 'icon-sm';
  title: string;
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <IconButton
          label={`Options for ${title}`}
          ref={options}
          size={size}
          tip='Options'
        >
          <Ellipsis aria-hidden='true' />
        </IconButton>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align={align}
        onCloseAutoFocus={renaming.onCloseAutoFocus}
      >
        <ChatMenuItems
          {...actions.menu}
          {...shared.items}
          {...trace.items}
          onRename={renaming.start}
          parts={dropdownParts}
        />
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function MobileChatHeader({ id }: { id: number }) {
  const header = useChatHeader(id);

  const known = useChatTitle(id);

  const title = conversationTitle(known);

  return (
    <>
      {header.renaming.editing ? (
        <ChatRename
          className='min-w-0 flex-1 text-center'
          header={header}
          title={title}
        />
      ) : (
        <span className='min-w-0 flex-1 truncate text-center text-sm font-medium'>
          {known === undefined ? 'Lab' : title}
        </span>
      )}
      {!header.unavailable && (
        <ChatOptions align='end' header={header} size='icon' title={title} />
      )}
      {header.shared.dialogs}
      {header.trace.sheet}
    </>
  );
}

export function ChatHeader({ id }: { id: number }) {
  const header = useChatHeader(id);

  const { actions, people, projectId, reader, renaming, shared } = header;

  const { pinned } = actions.menu;

  const known = useChatTitle(id);

  const title = conversationTitle(known);

  const pin = pinned ? 'Unpin' : 'Pin';

  return (
    <header className='hidden h-12 shrink-0 items-center gap-1 px-3 md:flex'>
      {projectId !== null && <ProjectCrumb id={projectId} />}
      {renaming.editing ? (
        <ChatRename className='max-w-md' header={header} title={title} />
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
      {!reader && (
        <IconButton
          aria-pressed={pinned}
          label={pin}
          onClick={actions.menu.onPin}
          size='icon-sm'
        >
          <Pin aria-hidden='true' className={cn(pinned && 'fill-current')} />
        </IconButton>
      )}
      <ChatOptions align='start' header={header} size='icon-sm' title={title} />
      {people && (
        <PeopleButton onClick={shared.onPeople} people={speakersIn(people)} />
      )}
      {shared.items.onShare && (
        <Button
          className='ml-auto'
          onClick={shared.items.onShare}
          size='sm'
          variant='ghost'
        >
          <UserPlus aria-hidden='true' />
          Share
        </Button>
      )}
      {shared.dialogs}
      {header.trace.sheet}
    </header>
  );
}
