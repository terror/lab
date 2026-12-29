import { AttachMenu } from '@/components/composer/attach-menu';
import {
  attachmentLimitMessage,
  useAttachmentIntake,
} from '@/components/composer/attachment-intake';
import { AttachmentPreviews } from '@/components/composer/attachment-previews';
import {
  CommandMenu,
  useCommandMenu,
} from '@/components/composer/command-menu';
import {
  AskLabButton,
  DictateButton,
  DraftAction,
  SendOrStop,
} from '@/components/composer/composer-buttons';
import { useDroppedFiles } from '@/components/composer/composer-drop';
import { ComposerQuotes } from '@/components/composer/composer-quotes';
import {
  Placeholder,
  useComposerTip,
} from '@/components/composer/composer-tip';
import { ComputerPicker } from '@/components/composer/computer-picker';
import { DraftMarks } from '@/components/composer/draft-marks';
import {
  MentionMenu,
  useMentionMenu,
} from '@/components/composer/mention-menu';
import { ModelPicker } from '@/components/composer/model-picker';
import { ModelReplaced } from '@/components/composer/model-replaced';
import { NoModels } from '@/components/composer/no-models';
import { AutosizeTextarea } from '@/components/ui/autosize-textarea';
import { MarginNote } from '@/components/ui/margin-note';
import { type CommandContext, type SlashCommand } from '@/lib/chat/commands';
import { useDictation } from '@/lib/chat/dictation';
import type { Speaker } from '@/lib/chat/speakers';
import type { Attachment } from '@/lib/data/attachments';
import { notes, useCurrentNote } from '@/lib/data/hints';
import { type ModelChoice, useAnsweringModel } from '@/lib/data/models';
import { notify, notifyError } from '@/lib/feel/notify';
import { useMediaQuery } from '@/lib/media';
import { useOnline } from '@/lib/online';
import { cn } from '@/lib/utils';
import { asksLab, toggleLab } from '@lab/protocol/mentions';
import {
  useEffect,
  useEffectEvent,
  useRef,
  useState,
  type ComponentProps,
  type Dispatch,
  type KeyboardEvent,
  type Ref,
  type SetStateAction,
  type SubmitEvent,
} from 'react';

type Delivery = 'background' | 'steer' | 'submit';

const noQuotes: string[] = [];

const nobody: Speaker[] = [];

const ignoreQuotes = () => undefined;

const noCommandContext: CommandContext = {
  conversationId: undefined,
  lastReply: undefined,
  newChat: undefined,
};

const deferred = {
  answer: { hint: 'Answer Lab’s question', label: 'Answer' },
  queue: { hint: 'Send after this answer', label: 'Queue' },
  say: { hint: 'Send to everyone here', label: 'Send' },
};

const sharedPlaceholder = 'Write a message…';

function deferral(answering: boolean, asking: boolean) {
  if (answering) {
    return deferred.answer;
  }

  return asking ? deferred.queue : deferred.say;
}

export function Composer({
  answering = false,
  attachments,
  commandContext = noCommandContext,
  computer,
  draft,
  inputRef,
  model: chosen,
  onAttachmentsChange,
  onBackground,
  onDraftChange,
  onModelChange,
  onQuotesChange = ignoreQuotes,
  onSteer,
  onStop,
  onSubmit,
  people = nobody,
  shared = false,
  placeholder = shared ? sharedPlaceholder : 'Ask anything…',
  quotes = noQuotes,
  running,
  submitting,
  tips,
}: {
  answering?: boolean;
  attachments: Attachment[];
  commandContext?: CommandContext;
  computer?: ComponentProps<typeof ComputerPicker>;
  draft: string;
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
  people?: Speaker[];
  placeholder?: string;
  quotes?: string[];
  running?: boolean;
  shared?: boolean;
  submitting?: boolean;
  tips?: boolean;
}) {
  const note = useCurrentNote();
  const { model, replacement } = useAnsweringModel(chosen);
  const [focused, setFocused] = useState(false);
  const [pending, setPending] = useState<Delivery>();
  const marks = useRef<HTMLDivElement>(null);
  const touch = useMediaQuery('(pointer: coarse)');
  const online = useOnline();

  const content = draft.trim();

  const dictation = useDictation(onDraftChange);

  const empty = !content && attachments.length === 0 && !dictation.holding;

  const listening = dictation.state.kind === 'listening';

  const writing = dictation.state.kind === 'writing';

  const watching = tips === true && focused && !touch;

  const tip = useComposerTip(
    watching,
    draft === '' &&
      attachments.length === 0 &&
      running !== true &&
      submitting !== true &&
      !listening
  );

  const drafting = running === true && !empty;

  const asking = !shared || asksLab(content);

  const steering = drafting && onSteer !== undefined && asking && !answering;

  const { hint, label } = deferral(answering, asking);

  const stoppable = running === true && onStop !== undefined;

  const intake = useAttachmentIntake({
    attachments,
    model,
    onAttachmentsChange,
  });

  useDroppedFiles((files) => void intake.addFiles(files));

  const unready = empty || submitting === true || intake.waiting;

  const transcribing = pending !== undefined && dictation.holding;

  const blocked = unready || transcribing;

  const senders = {
    background: onBackground,
    steer: steering ? onSteer : onSubmit,
    submit: onSubmit,
  };

  const deliver = (delivery: Delivery) => {
    if (unready) {
      return;
    }

    if (intake.room < 0) {
      notifyError(attachmentLimitMessage);
      return;
    }

    dictation.cancel();
    senders[delivery]?.(content);
  };

  const send = (delivery: Delivery) => {
    if (blocked) {
      return;
    }

    if (dictation.holding) {
      setPending(delivery);
      dictation.stop();
      return;
    }

    deliver(delivery);
  };

  const settle = useEffectEvent((delivery: Delivery) => {
    if (dictation.state.kind === 'written') {
      deliver(delivery);
    }
  });

  useEffect(() => {
    if (pending && !dictation.holding) {
      settle(pending);
    }
  }, [dictation.holding, pending]);

  const dictate = () => {
    setPending(undefined);
    dictation.start();
  };

  const runCommand = async (command: SlashCommand) => {
    onDraftChange('');

    try {
      const message = await command.run(commandContext);

      if (message) {
        notify(message);
      }
    } catch (failure) {
      notifyError(failure instanceof Error ? failure.message : String(failure));
    }
  };

  const commands = useCommandMenu(
    draft,
    commandContext,
    (command) => void runCommand(command)
  );

  const mentions = useMentionMenu(draft, shared ? people : undefined);

  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (commands.onKeyDown(event) || mentions.onKeyDown(event)) {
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
      send('background');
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
        send(steering && command ? 'steer' : 'submit');
      }
    }
  };

  const onFormSubmit = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    send('submit');
  };

  return (
    <form onSubmit={onFormSubmit} className='relative w-full'>
      <CommandMenu menu={commands} />
      <MentionMenu menu={mentions} />
      <div
        className='flex flex-col rounded-3xl border bg-card shadow-sm focus-ring-within'
        data-slot='composer-box'
      >
        <ComposerQuotes onQuotesChange={onQuotesChange} quotes={quotes} />
        <AttachmentPreviews
          attachments={attachments}
          onAttachmentsChange={onAttachmentsChange}
          reading={intake.reading}
        />
        <div className='relative flex flex-col'>
          {shared && <DraftMarks people={people} ref={marks} text={draft} />}
          <AutosizeTextarea
            {...commands.textbox}
            {...mentions.textbox}
            aria-label='Message'
            className={cn(
              'relative max-h-72 resize-none bg-transparent px-5 pt-4 pb-2 leading-snug placeholder:text-muted-foreground',
              tips && 'placeholder:text-transparent'
            )}
            maxRows={12}
            minRows={1}
            aria-description={tip}
            onBlur={() => {
              setFocused(false);
              mentions.onLeave();
            }}
            onChange={(event) => {
              if (listening) {
                dictation.onType();
              }

              note?.retire();
              onDraftChange(event.target.value);
              mentions.onCaret(event.target);
            }}
            onFocus={() => setFocused(true)}
            onKeyDown={onKeyDown}
            onPaste={intake.onPaste}
            onScroll={({ currentTarget }) => {
              if (marks.current) {
                marks.current.scrollTop = currentTarget.scrollTop;
              }
            }}
            onSelect={({ currentTarget }) => mentions.onCaret(currentTarget)}
            placeholder={placeholder}
            ref={inputRef}
            value={draft}
          />
          {tips && draft === '' && <Placeholder text={tip ?? placeholder} />}
        </div>
        <div className='flex items-center gap-2 px-3 pb-3'>
          <AttachMenu
            background={
              onBackground && {
                disabled: blocked,
                run: () => send('background'),
              }
            }
            intake={intake}
          />
          {computer && <ComputerPicker {...computer} />}
          {shared && !answering && (
            <AskLabButton
              asking={asking}
              onToggle={() => onDraftChange(toggleLab)}
            />
          )}
          <div className='ml-auto flex min-w-0 items-center gap-2 pointer-coarse:gap-3'>
            {!drafting && onModelChange && (
              <ModelPicker onChange={onModelChange} value={model} />
            )}
            {dictation.supported && (!drafting || listening || writing) && (
              <DictateButton
                listening={listening}
                onClick={listening ? dictation.stop : dictate}
                writing={writing}
              />
            )}
            {steering && (
              <DraftAction
                aria-keyshortcuts='Meta+Enter'
                disabled={blocked}
                hint='Steer the current answer'
                keys='⌘↵'
                onClick={() => send('steer')}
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
              sending={submitting === true || transcribing}
              stopping={stoppable}
            />
          </div>
        </div>
      </div>
      {submitting && !online && (
        <output className='mt-2 block px-4 text-sm text-muted-foreground'>
          You’re offline. Lab will send this when you’re back.
        </output>
      )}
      <NoModels />
      <ModelReplaced model={replacement} />
      <MarginNote className='absolute inset-x-0 top-full px-5 pt-1.5'>
        {note && <span className='block truncate'>{notes[note.id]}</span>}
      </MarginNote>
    </form>
  );
}
