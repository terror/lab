import type { Versions } from '@/components/chat/versions';
import type { Voice } from '@/components/chat/voices';
import { DocumentCard } from '@/components/files/document-card';
import { FileChip } from '@/components/files/file-chip';
import { ImageCard } from '@/components/files/image-card';
import { AutosizeTextarea } from '@/components/ui/autosize-textarea';
import { Bubble, BubbleContent } from '@/components/ui/bubble';
import { Button } from '@/components/ui/button';
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuTrigger,
} from '@/components/ui/context-menu';
import { IconButton } from '@/components/ui/icon-button';
import { LabMark } from '@/components/ui/lab-mark';
import { Mention } from '@/components/ui/mention';
import {
  Message,
  MessageContent,
  MessageFooter,
} from '@/components/ui/message';
import { UserAvatar } from '@/components/ui/user-avatar';
import type { BubbleFile, UserBubble } from '@/lib/chat/bubbles';
import { quotePreview, splitQuotes } from '@/lib/chat/quotes';
import { splitSkill } from '@/lib/chat/skill';
import {
  type Speaker,
  mentionLabels,
  useSpeakersIn,
} from '@/lib/chat/speakers';
import { ToolConversation } from '@/lib/chat/tool-history';
import { copyText } from '@/lib/clipboard';
import { composing } from '@/lib/composing';
import { useUnsentEdit } from '@/lib/data/branches';
import { documentKindOf } from '@/lib/data/documents';
import { uploadUrl } from '@/lib/data/uploads';
import { notifyError } from '@/lib/feel/notify';
import { focusAtEnd } from '@/lib/focus';
import { useTouch, usePhone } from '@/lib/media';
import { canShare, shareText } from '@/lib/share';
import { dayTime } from '@/lib/time';
import { cn } from '@/lib/utils';
import { splitMentions } from '@lab/protocol/mentions';
import { Link } from '@tanstack/react-router';
import {
  ChevronLeft,
  ChevronRight,
  Copy,
  Pencil,
  Share,
  WandSparkles,
  X,
} from 'lucide-react';
import {
  type KeyboardEvent,
  type ReactNode,
  useCallback,
  useContext,
  useRef,
  useState,
} from 'react';

function EditMessage({
  focus,
  onCancel,
  onChange,
  onSubmit,
  value,
}: {
  focus: boolean;
  onCancel: () => void;
  onChange: (value: string) => void;
  onSubmit: ((content: string) => void) | undefined;
  value: string;
}) {
  const touch = useTouch();

  const content = value.trim();

  const send = () => {
    if (content && onSubmit) {
      onSubmit(content);
    }
  };

  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (composing(event)) {
      return;
    }

    if (event.key === 'Escape') {
      onCancel();
    }

    if (event.key === 'Enter' && !event.shiftKey && !touch) {
      event.preventDefault();
      send();
    }
  };

  return (
    <form
      aria-label='Edit message'
      className='flex w-full flex-col gap-2 rounded-2xl bg-muted p-3'
      onSubmit={(event) => {
        event.preventDefault();
        send();
      }}
    >
      <AutosizeTextarea
        aria-label='Message'
        className='resize-none bg-transparent px-1 text-base leading-snug outline-none bidi-plaintext'
        data-keeps-escape
        maxRows={12}
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={onKeyDown}
        ref={focus ? focusAtEnd : undefined}
        value={value}
      />
      <div className='flex justify-end gap-2'>
        <Button onClick={onCancel} size='sm' type='button' variant='ghost'>
          Cancel
        </Button>
        <Button disabled={!content || !onSubmit} size='sm' type='submit'>
          Send
        </Button>
      </div>
    </form>
  );
}

function VersionLink({
  children,
  id,
  label,
}: {
  children: ReactNode;
  id: number | undefined;
  label: string;
}) {
  if (id === undefined) {
    return (
      <IconButton disabled label={label} size='icon-xs' variant='ghost'>
        {children}
      </IconButton>
    );
  }

  return (
    <IconButton asChild label={label} size='icon-xs' variant='ghost'>
      <Link params={{ id }} to='/c/$id'>
        {children}
      </Link>
    </IconButton>
  );
}

export function VersionSwitcher({ chats, index }: Versions) {
  return (
    <nav
      aria-label='Versions'
      className='flex items-center gap-0.5 text-xs text-muted-foreground tabular-nums'
    >
      <VersionLink id={chats[index - 1]} label='Previous version'>
        <ChevronLeft aria-hidden='true' />
      </VersionLink>
      <span>
        {index + 1} of {chats.length}
      </span>
      <VersionLink id={chats[index + 1]} label='Next version'>
        <ChevronRight aria-hidden='true' />
      </VersionLink>
    </nav>
  );
}

function AttachedFile({
  name,
  sent,
  uploadId,
}: BubbleFile & { sent: boolean }) {
  if (!uploadId) {
    return <FileChip name={name} />;
  }

  const kind = documentKindOf(name);

  if (kind) {
    return (
      <DocumentCard kind={kind} name={name} sent={sent} uploadId={uploadId} />
    );
  }

  return <FileChip href={uploadUrl(uploadId)} name={name} />;
}

function SentTime({ className, sent }: { className?: string; sent: number }) {
  const { day, time } = dayTime(sent);

  return (
    <time
      className={cn('shrink-0', className)}
      dateTime={new Date(sent).toISOString()}
    >
      {day === 'today' ? time : `${day} ${time}`}
    </time>
  );
}

function SpeakerName({ sent, speaker }: { sent?: number; speaker: Speaker }) {
  return (
    <p className='flex items-baseline gap-2 text-xs text-muted-foreground'>
      <span className={cn('truncate text-sm font-medium', speaker.tone?.ink)}>
        {speaker.label ?? speaker.name}
      </span>
      {sent !== undefined && <SentTime sent={sent} />}
    </p>
  );
}

function MentionText({
  names,
  shared,
  text,
}: {
  names: string[] | undefined;
  shared: boolean;
  text: string;
}) {
  const speakers = useSpeakersIn(useContext(ToolConversation));

  const labels = mentionLabels(names ?? [], shared ? speakers : undefined);

  return splitMentions(text, [...labels.keys()]).map((part, index) =>
    part.name !== undefined && labels.has(part.name) ? (
      <Mention key={index} className={labels.get(part.name)}>
        {part.text}
      </Mention>
    ) : (
      part.text
    )
  );
}

function HoldMenu({
  children,
  onEdit,
  sent,
  text,
}: {
  children: ReactNode;
  onEdit: (() => void) | undefined;
  sent: number | undefined;
  text: string;
}) {
  const phone = usePhone();
  const edited = useRef(false);

  if (!phone) {
    return children;
  }

  return (
    <ContextMenu>
      <ContextMenuTrigger asChild>{children}</ContextMenuTrigger>
      <ContextMenuContent
        onCloseAutoFocus={(event) => {
          if (edited.current) {
            event.preventDefault();
          }
        }}
      >
        {sent !== undefined && (
          <p className='px-2 py-1.5 text-xs text-muted-foreground first-letter:uppercase'>
            <SentTime sent={sent} />
          </p>
        )}
        <ContextMenuItem
          onSelect={() => {
            copyText(text).catch((error: Error) => notifyError(error.message));
          }}
        >
          <Copy aria-hidden='true' />
          Copy
        </ContextMenuItem>
        {onEdit && (
          <ContextMenuItem
            onSelect={() => {
              edited.current = true;
              onEdit();
            }}
          >
            <Pencil aria-hidden='true' />
            Edit
          </ContextMenuItem>
        )}
        {canShare && (
          <ContextMenuItem onSelect={() => shareText(text)}>
            <Share aria-hidden='true' />
            Share
          </ContextMenuItem>
        )}
      </ContextMenuContent>
    </ContextMenu>
  );
}

export function UserMessage({
  bubble,
  entryId,
  latest = false,
  onAsk,
  onEdit,
  place,
  sent,
  speaker,
  versions,
}: {
  bubble: UserBubble;
  entryId?: number;
  latest?: boolean;
  onAsk?: (text: string) => void;
  onEdit?: (content: string) => void;
  place?: Voice['place'];
  sent?: number;
  speaker?: Speaker;
  versions?: ReactNode;
}) {
  const [edit, setEdit] = useUnsentEdit(useContext(ToolConversation), entryId);
  const [opened, setOpened] = useState(false);

  const editing = edit !== undefined;

  const { quotes, text: said } = splitQuotes(bubble.text);

  const { skill, text } = splitSkill(said);

  const cancelled = useRef(false);

  const editButton = useCallback((node: HTMLButtonElement | null) => {
    if (node && cancelled.current) {
      cancelled.current = false;
      node.focus();
    }
  }, []);

  const startEditing = () => {
    setOpened(true);
    setEdit(bubble.text);
  };

  const align = speaker ? 'start' : 'end';

  const next = place === 'next';

  const actionable = entryId !== undefined && place === undefined;

  const attached = cn('flex flex-wrap gap-2', !speaker && 'justify-end');

  return (
    <Message align={align}>
      {speaker && !next && (
        <UserAvatar tone={speaker.tone?.wash} user={speaker} />
      )}
      <MessageContent
        className={cn(speaker && 'gap-1', speaker && next && 'pl-10')}
      >
        {speaker && !next && <SpeakerName sent={sent} speaker={speaker} />}
        {speaker && next && <p className='sr-only'>{speaker.name}</p>}
        {bubble.images.length > 0 && (
          <div className={attached}>
            {bubble.images.map((source, index) => (
              <ImageCard
                key={index}
                className='max-h-48'
                index={index}
                name='Image'
                pictures={bubble.images.map((src) => ({ name: 'Image', src }))}
                src={source}
              />
            ))}
          </div>
        )}
        {bubble.files.length > 0 && (
          <div className={attached}>
            {bubble.files.map((file, index) => (
              <AttachedFile
                key={index}
                {...file}
                sent={entryId !== undefined}
              />
            ))}
          </div>
        )}
        {editing && (
          <EditMessage
            focus={opened}
            onCancel={() => {
              cancelled.current = true;
              setEdit(undefined);
            }}
            onChange={setEdit}
            onSubmit={onEdit}
            value={edit}
          />
        )}
        {!editing && bubble.text && (
          <div
            className={cn(
              'flex w-full items-center gap-1',
              !speaker && 'flex-row-reverse'
            )}
          >
            <HoldMenu
              onEdit={onEdit && startEditing}
              sent={speaker ? undefined : sent}
              text={bubble.text}
            >
              <Bubble align={align}>
                <BubbleContent
                  className={cn(
                    'flex flex-col gap-2 rounded-2xl px-4 text-base whitespace-pre-wrap',
                    speaker && !next && 'rounded-tl-md'
                  )}
                >
                  {quotes.map((quote, index) => (
                    <blockquote
                      key={index}
                      className='line-clamp-4 border-l-2 border-foreground/20 pl-3 text-sm text-muted-foreground'
                    >
                      {quotePreview(quote)}
                    </blockquote>
                  ))}
                  {skill !== undefined && (
                    <div className='flex items-center gap-2 text-sm text-muted-foreground'>
                      <WandSparkles
                        aria-hidden='true'
                        className='size-4 shrink-0'
                      />
                      <span className='sr-only'>Skill:</span>
                      {skill}
                    </div>
                  )}
                  {text && (
                    <div className='bidi-plaintext'>
                      <MentionText
                        names={bubble.names}
                        shared={bubble.sender.kind === 'person'}
                        text={text}
                      />
                    </div>
                  )}
                </BubbleContent>
              </Bubble>
            </HoldMenu>
            {onAsk && text && (
              <div
                className={cn(
                  'shrink-0 hover-reveal group-hover/message:opacity-100',
                  !latest && 'pointer-coarse:hidden'
                )}
              >
                <IconButton label='Ask Lab' onClick={() => onAsk(text)}>
                  <LabMark className='size-4' />
                </IconButton>
              </div>
            )}
          </div>
        )}
        {!editing && (actionable || versions) && (
          <MessageFooter className='min-h-8 gap-0.5 px-0 pointer-coarse:gap-4'>
            {!speaker && sent !== undefined && (
              <SentTime
                className='px-1 font-normal hover-reveal group-hover/message:opacity-100 first-letter:uppercase phone:hidden'
                sent={sent}
              />
            )}
            {onEdit && (
              <div className='hover-reveal group-hover/message:opacity-100'>
                <IconButton
                  label='Edit'
                  onClick={startEditing}
                  ref={editButton}
                >
                  <Pencil aria-hidden='true' className='size-4' />
                </IconButton>
              </div>
            )}
            {versions}
          </MessageFooter>
        )}
      </MessageContent>
    </Message>
  );
}

const queueLabels = {
  queued: 'Queued',
  steering: 'Steering',
  unsent: 'Not sent',
};

export type QueueState = 'next' | keyof typeof queueLabels;

export function QueuedMessage({
  bubble,
  onCancel,
  onSend,
  speaker,
  state,
}: {
  bubble: UserBubble;
  onCancel?: () => void;
  onSend?: () => void;
  speaker?: Speaker;
  state: QueueState;
}) {
  return (
    <div
      className={cn(
        'flex flex-col gap-1',
        speaker ? 'items-start' : 'items-end'
      )}
    >
      <div className='w-full opacity-60'>
        <UserMessage bubble={bubble} speaker={speaker} />
      </div>
      <div
        className={cn(
          'flex items-center gap-1 text-xs text-muted-foreground',
          speaker && 'pl-10'
        )}
      >
        {state === 'next' && <LabMark className='size-3.5' />}
        {state === 'next'
          ? `Lab will answer ${speaker?.label ?? speaker?.name ?? 'you'} next`
          : queueLabels[state]}
        {state === 'unsent' && onSend && (
          <Button onClick={onSend} size='sm' variant='ghost'>
            Send
          </Button>
        )}
        {onCancel && (
          <IconButton
            className='text-muted-foreground'
            label='Cancel queued message'
            onClick={onCancel}
            size='icon-xs'
            variant='ghost'
          >
            <X aria-hidden='true' />
          </IconButton>
        )}
      </div>
    </div>
  );
}
