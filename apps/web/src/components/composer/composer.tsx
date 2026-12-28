import {
  CommandMenu,
  useCommandMenu,
} from '@/components/composer/command-menu';
import {
  AttachMenu,
  AttachmentPreviews,
  attachmentLimitMessage,
  useAttachmentIntake,
} from '@/components/composer/composer-attachments';
import { ComposerQuotes } from '@/components/composer/composer-quotes';
import { ModelPicker } from '@/components/composer/model-picker';
import { ErrorMessage } from '@/components/shared/error-message';
import { CompactLoadError } from '@/components/shared/load-error';
import { Button } from '@/components/ui/button';
import { IconButton } from '@/components/ui/icon-button';
import { Kbd } from '@/components/ui/kbd';
import { MarginNote } from '@/components/ui/margin-note';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import { type CommandContext, type SlashCommand } from '@/lib/chat/commands';
import { useDictation } from '@/lib/chat/dictation';
import type { Attachment } from '@/lib/data/attachments';
import { useTip } from '@/lib/data/capabilities';
import { notes, useCurrentNote } from '@/lib/data/hints';
import { type ModelChoice, modelsQueryOptions } from '@/lib/data/models';
import { useAdmin } from '@/lib/data/profile';
import { fade, spring } from '@/lib/feel/motion';
import { useMediaQuery } from '@/lib/media';
import { usePhoneShare } from '@/lib/native';
import { useOnline } from '@/lib/online';
import { cn } from '@/lib/utils';
import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { ArrowUp, Mic, Square } from 'lucide-react';
import { AnimatePresence, m } from 'motion/react';
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ComponentProps,
  type Dispatch,
  type KeyboardEvent,
  type Ref,
  type SetStateAction,
  type SubmitEvent,
} from 'react';
import TextareaAutosize from 'react-textarea-autosize';
import { toast } from 'sonner';

const IDLE_MS = 5000;

const noQuotes: string[] = [];

const ignoreQuotes = () => undefined;

const noCommandContext: CommandContext = {
  conversationId: undefined,
  lastReply: undefined,
  newChat: undefined,
};

function NoModels() {
  const admin = useAdmin();
  const models = useQuery(modelsQueryOptions);

  if (models.isLoadingError) {
    return (
      <CompactLoadError
        className='mt-2 px-4'
        onRetry={() => models.refetch()}
        subject='models'
      />
    );
  }

  const catalog = models.data?.models;

  if (catalog?.length !== 0) {
    return null;
  }

  if (!admin) {
    return (
      <p className='mt-2 px-4 text-sm text-muted-foreground'>
        Lab doesn’t have any models yet. Ask the admin to add a provider.
      </p>
    );
  }

  return (
    <p className='mt-2 px-4 text-sm text-muted-foreground'>
      Add a model provider in{' '}
      <Link
        className='font-medium text-foreground underline-offset-4 hover:underline'
        search={{ section: 'providers' }}
        to='/settings'
      >
        Settings → Providers
      </Link>{' '}
      to start chatting.
    </p>
  );
}

function DictateButton({
  listening,
  onClick,
  writing,
}: {
  listening: boolean;
  onClick: () => void;
  writing: boolean;
}) {
  const button = useRef<HTMLButtonElement>(null);

  useLayoutEffect(() => {
    const mic = button.current;

    return () => {
      if (document.activeElement === mic) {
        mic?.form?.querySelector('textarea')?.focus();
      }
    };
  }, []);

  return (
    <IconButton
      ref={button}
      aria-pressed={listening}
      className={cn(
        'rounded-full',
        listening &&
          'bg-foreground text-background hover:bg-foreground/90 hover:text-background motion-safe:animate-pulse',
        writing && 'motion-safe:animate-pulse'
      )}
      disabled={writing}
      label={listening ? 'Stop dictation' : 'Dictate'}
      onClick={onClick}
    >
      <Mic aria-hidden='true' />
    </IconButton>
  );
}

function DraftAction({
  hint,
  keys,
  ...props
}: ComponentProps<typeof Button> & { hint: string; keys: string }) {
  const touch = useMediaQuery('(pointer: coarse)');

  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button size='sm' {...props} />
      </TooltipTrigger>
      <TooltipContent>
        {hint}
        {!touch && <Kbd>{keys}</Kbd>}
      </TooltipContent>
    </Tooltip>
  );
}

const actions = {
  send: {
    glyph: <ArrowUp aria-hidden='true' />,
    label: 'Send',
    type: 'submit',
  },
  stop: {
    glyph: <Square aria-hidden='true' className='size-3 fill-current' />,
    label: 'Stop',
    type: 'button',
  },
} as const;

function SendOrStop({
  disabled,
  onStop,
  stopping,
}: {
  disabled: boolean;
  onStop: (() => void) | undefined;
  stopping: boolean;
}) {
  const mode = stopping ? 'stop' : 'send';

  const { glyph, label, type } = actions[mode];

  const button = useRef<HTMLButtonElement>(null);

  useLayoutEffect(() => {
    if (!stopping && document.activeElement === button.current) {
      button.current?.form?.querySelector('textarea')?.focus();
    }
  }, [stopping]);

  return (
    <Button
      ref={button}
      aria-label={label}
      className='rounded-full'
      disabled={!stopping && disabled}
      onClick={stopping ? onStop : undefined}
      size='icon'
      type={type}
    >
      <AnimatePresence initial={false}>
        <m.span
          key={mode}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          className='absolute inset-0 grid place-items-center'
          exit={{ opacity: 0, scale: 0.4, transition: fade.leave, y: -4 }}
          initial={{ opacity: 0, scale: 0.4 }}
          transition={{ ...spring.snap, opacity: fade.fast }}
        >
          {glyph}
        </m.span>
      </AnimatePresence>
    </Button>
  );
}

const deferred = {
  answer: { hint: 'Answer Lab’s question', label: 'Answer' },
  queue: { hint: 'Send after this answer', label: 'Queue' },
};

const activity = ['keydown', 'pointerdown', 'wheel'] as const;

function useIdle(active: boolean) {
  const [idle, setIdle] = useState(false);

  useEffect(() => {
    if (!active) {
      return undefined;
    }

    let timer = setTimeout(() => setIdle(true), IDLE_MS);

    const restart = () => {
      clearTimeout(timer);
      timer = setTimeout(() => setIdle(true), IDLE_MS);
    };

    for (const event of activity) {
      window.addEventListener(event, restart, { passive: true });
    }

    return () => {
      clearTimeout(timer);

      for (const event of activity) {
        window.removeEventListener(event, restart);
      }

      setIdle(false);
    };
  }, [active]);

  return active && idle;
}

function Placeholder({ text }: { text: string }) {
  const reduced = useMediaQuery('(prefers-reduced-motion: reduce)');

  const transition = reduced ? { duration: 0 } : fade.base;

  return (
    <span
      aria-hidden='true'
      className='pointer-events-none absolute inset-x-0 top-0 grid px-5 pt-4 leading-snug text-muted-foreground select-none'
    >
      <AnimatePresence initial={false}>
        <m.span
          key={text}
          animate={{ opacity: 1, transition }}
          className='col-start-1 row-start-1 truncate'
          exit={{ opacity: 0, transition }}
          initial={{ opacity: 0 }}
        >
          {text}
        </m.span>
      </AnimatePresence>
    </span>
  );
}

export function Composer({
  answering = false,
  attachments,
  commandContext = noCommandContext,
  draft,
  error,
  inputRef,
  model,
  onAttachmentsChange,
  onBackground,
  onDraftChange,
  onModelChange,
  onQuotesChange = ignoreQuotes,
  onSteer,
  onStop,
  onSubmit,
  placeholder = 'Ask anything…',
  quotes = noQuotes,
  running,
  submitting,
  tips,
}: {
  answering?: boolean;
  attachments: Attachment[];
  commandContext?: CommandContext;
  draft: string;
  error?: string;
  inputRef?: Ref<HTMLTextAreaElement>;
  model: ModelChoice | undefined;
  onAttachmentsChange: Dispatch<SetStateAction<Attachment[]>>;
  onBackground?: (content: string) => void;
  onDraftChange: Dispatch<SetStateAction<string>>;
  onModelChange?: (model: ModelChoice) => void;
  onQuotesChange?: (quotes: string[]) => void;
  onSteer?: (content: string) => void;
  onStop?: () => void;
  onSubmit: (content: string) => void;
  placeholder?: string;
  quotes?: string[];
  running?: boolean;
  submitting?: boolean;
  tips?: boolean;
}) {
  const [attachError, setAttachError] = useState<string>();
  const note = useCurrentNote();
  const [focused, setFocused] = useState(false);
  const touch = useMediaQuery('(pointer: coarse)');
  const online = useOnline();

  const content = draft.trim();
  const empty = !content && attachments.length === 0;

  const dictation = useDictation(onDraftChange);

  const listening = dictation.state.kind === 'listening';

  const writing = dictation.state.kind === 'writing';

  const watching = tips === true && focused && !touch;

  const idle = useIdle(
    watching &&
      draft === '' &&
      attachments.length === 0 &&
      running !== true &&
      submitting !== true &&
      !listening
  );

  const tip = useTip(watching, idle);

  const dictationError =
    dictation.state.kind === 'failed' ? dictation.state.message : undefined;

  const drafting = running === true && !empty;

  const steering = drafting && onSteer !== undefined && !answering;

  const { hint, label } = deferred[answering ? 'answer' : 'queue'];

  const stoppable = running === true && onStop !== undefined;

  const intake = useAttachmentIntake({
    attachments,
    model,
    onAttachmentsChange,
    onError: setAttachError,
  });

  usePhoneShare(intake.ready, (files, text) => {
    void intake.addFiles(files);

    if (text) {
      onDraftChange((current) =>
        current.split('\n\n').includes(text)
          ? current
          : [current, text].filter(Boolean).join('\n\n')
      );
    }
  });

  const blocked =
    empty || submitting === true || intake.reading || dictation.holding;

  const ready = () => {
    if (blocked) {
      return false;
    }

    if (intake.room < 0) {
      setAttachError(attachmentLimitMessage);
      return false;
    }

    dictation.cancel();
    setAttachError(undefined);

    return true;
  };

  const submit = (steer: boolean) => {
    if (!ready()) {
      return;
    }

    if (steer && onSteer) {
      onSteer(content);
      return;
    }

    onSubmit(content);
  };

  const background = () => {
    if (!onBackground || !ready()) {
      return;
    }

    onBackground(content);
  };

  const runCommand = async (command: SlashCommand) => {
    onDraftChange('');
    setAttachError(undefined);

    try {
      const message = await command.run(commandContext);

      if (message) {
        toast(message);
      }
    } catch (failure) {
      setAttachError(
        failure instanceof Error ? failure.message : String(failure)
      );
    }
  };

  const commands = useCommandMenu(
    draft,
    commandContext,
    (command) => void runCommand(command)
  );

  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (commands.onKeyDown(event)) {
      return;
    }

    const command = event.metaKey || event.ctrlKey;

    const { selectionEnd, selectionStart, value } = event.currentTarget;

    if (
      event.key === 'Enter' &&
      event.altKey &&
      onBackground &&
      !event.nativeEvent.isComposing
    ) {
      event.preventDefault();
      background();
      return;
    }

    if (
      event.key === 'Enter' &&
      !event.shiftKey &&
      !event.nativeEvent.isComposing &&
      (command || !touch)
    ) {
      event.preventDefault();

      if (value.slice(selectionStart, selectionEnd) !== '…') {
        submit(steering && command);
      }
    }
  };

  const onFormSubmit = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    submit(false);
  };

  return (
    <form onSubmit={onFormSubmit} className='relative w-full'>
      {commands.open && (
        <CommandMenu
          id={commands.id}
          matches={commands.matches}
          onRun={commands.run}
          selected={commands.selected}
        />
      )}
      <div className='flex flex-col rounded-3xl border bg-background shadow-sm focus-ring-within'>
        <ComposerQuotes onQuotesChange={onQuotesChange} quotes={quotes} />
        <AttachmentPreviews
          attachments={attachments}
          onAttachmentsChange={onAttachmentsChange}
        />
        <div className='relative flex flex-col'>
          <TextareaAutosize
            {...commands.textbox}
            aria-label='Message'
            className={cn(
              'max-h-72 resize-none bg-transparent px-5 pt-4 pb-2 leading-snug placeholder:text-muted-foreground',
              tips && 'placeholder:text-transparent'
            )}
            maxRows={12}
            minRows={1}
            aria-description={tip}
            onBlur={() => setFocused(false)}
            onChange={(event) => {
              if (listening) {
                dictation.onType();
              }

              note?.retire();
              onDraftChange(event.target.value);
            }}
            onFocus={() => setFocused(true)}
            onKeyDown={onKeyDown}
            onPaste={intake.onPaste}
            placeholder={placeholder}
            ref={inputRef}
            value={draft}
          />
          {tips && draft === '' && <Placeholder text={tip ?? placeholder} />}
        </div>
        <div className='flex items-center gap-2 px-3 pb-3'>
          <AttachMenu
            background={onBackground && { disabled: blocked, run: background }}
            intake={intake}
          />
          <div className='ml-auto flex min-w-0 items-center gap-2 pointer-coarse:gap-3'>
            {!drafting && onModelChange && (
              <ModelPicker onChange={onModelChange} value={model} />
            )}
            {dictation.supported && (!drafting || listening || writing) && (
              <DictateButton
                listening={listening}
                onClick={listening ? dictation.stop : dictation.start}
                writing={writing}
              />
            )}
            {steering && (
              <DraftAction
                aria-keyshortcuts='Meta+Enter'
                disabled={blocked}
                hint='Steer the current answer'
                keys='⌘↵'
                onClick={() => submit(true)}
                type='button'
                variant='secondary'
              >
                Steer
              </DraftAction>
            )}
            {stoppable && !empty && (
              <DraftAction
                disabled={blocked}
                hint={hint}
                keys='↵'
                type='submit'
              >
                {label}
              </DraftAction>
            )}
            <SendOrStop
              disabled={blocked}
              onStop={onStop}
              stopping={stoppable}
            />
          </div>
        </div>
      </div>
      {(attachError ?? dictationError ?? error) && (
        <ErrorMessage className='mt-2 px-4'>
          {attachError ?? dictationError ?? error}
        </ErrorMessage>
      )}
      {submitting && !online && (
        <output className='mt-2 block px-4 text-sm text-muted-foreground'>
          You’re offline. Lab will send this when you’re back.
        </output>
      )}
      <NoModels />
      <MarginNote className='absolute inset-x-0 top-full px-5 pt-1.5'>
        {note && <span className='block truncate'>{notes[note.id]}</span>}
      </MarginNote>
    </form>
  );
}
