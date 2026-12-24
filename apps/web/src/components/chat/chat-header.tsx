import { useSharedMenu } from '@/components/chat/shared-menu';
import { ProjectFlask } from '@/components/projects/project-flask';
import { UserAvatar } from '@/components/sidebar/account-menu';
import {
  ChatMenuItems,
  RenameInput,
  dropdownParts,
  useChatActions,
  useRenaming,
} from '@/components/sidebar/chat-actions';
import { AvatarGroup, AvatarGroupCount } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { IconButton } from '@/components/ui/icon-button';
import { useChatTitle, useConversationSummary } from '@/lib/data/conversations';
import { useProject } from '@/lib/data/projects';
import type { ChatPerson } from '@/lib/data/sharing';
import { cn } from '@/lib/utils';
import { conversationTitle } from '@lab/client/chats';
import { Link } from '@tanstack/react-router';
import { ChevronRight, Ellipsis, Pin } from 'lucide-react';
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
        params={{ projectId: String(id) }}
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
  people: ChatPerson[];
}) {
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
          <UserAvatar key={person.id} className='size-6' user={person} />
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

export function ChatHeader({ id }: { id: number }) {
  const summary = useConversationSummary(id);
  const options = useRef<HTMLButtonElement>(null);
  const renaming = useRenaming(options);

  const projectId = summary.data?.projectId ?? null;

  const actions = useChatActions({
    id,
    pinned: summary.data?.pinned ?? false,
    projectId,
  });

  const { pinned } = actions.menu;

  const people = summary.data?.shared;

  const reader = summary.data?.owned === false;

  const shared = useSharedMenu({ id, owned: !reader, shared: Boolean(people) });

  const known = useChatTitle(id);

  const title = conversationTitle(known);

  const pin = pinned ? 'Unpin' : 'Pin';

  return (
    <header className='hidden h-12 shrink-0 items-center gap-1 px-3 md:flex'>
      {projectId !== null && <ProjectCrumb id={projectId} />}
      {renaming.editing ? (
        <RenameInput
          className='h-8 max-w-md bg-muted py-1 font-medium text-foreground'
          initial={title}
          onCancel={renaming.stop}
          onSubmit={(value) => {
            renaming.stop();
            actions.rename(value);
          }}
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
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <IconButton label='Chat options' ref={options} size='icon-sm'>
            <Ellipsis aria-hidden='true' />
          </IconButton>
        </DropdownMenuTrigger>
        <DropdownMenuContent
          align='start'
          onCloseAutoFocus={renaming.onCloseAutoFocus}
        >
          <ChatMenuItems
            {...actions.menu}
            {...shared.items}
            onRename={renaming.start}
            parts={dropdownParts}
          />
        </DropdownMenuContent>
      </DropdownMenu>
      {people && (
        <PeopleButton
          onClick={shared.onPeople}
          people={[...(people.owner ? [people.owner] : []), ...people.people]}
        />
      )}
      {shared.dialogs}
    </header>
  );
}
