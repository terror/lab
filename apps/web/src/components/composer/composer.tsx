import { AttachMenu } from '@/components/composer/attach-menu';
import {
  attachmentLimitMessage,
  useAttachmentIntake,
} from '@/components/composer/attachment-intake';
import { AttachmentPreviews } from '@/components/composer/attachment-previews';
import { typeInto, useCaret } from '@/components/composer/caret';
import {
  AskLabButton,
  DictateButton,
  DraftAction,
  SendOrStop,
} from '@/components/composer/composer-buttons';
import { useDroppedFiles } from '@/components/composer/composer-drop';
import { ComposerQuotes } from '@/components/composer/composer-quotes';
import { ComposerSkill } from '@/components/composer/composer-skill';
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
import { SlashMenu, useSlashMenu } from '@/components/composer/slash-menu';
import { AutosizeTextarea } from '@/components/ui/autosize-textarea';
import {
  type Command,
  type CommandContext,
  commandsFor,
} from '@/lib/chat/commands';
import { useDictation } from '@/lib/chat/dictation';
import { type Delivery, pendingDelivery } from '@/lib/chat/dictation-state';
import { type Speaker, mentionLabels } from '@/lib/chat/speakers';
import type { AttachedFile, Attachment } from '@/lib/data/attachments';
import { useComputerSwitch } from '@/lib/data/computer';
import {
  type ModelChoice,
  useAnsweringModel,
  useModelName,
} from '@/lib/data/models';
import { usePreference } from '@/lib/data/preferences';
import { notify, notifyError } from '@/lib/feel/notify';
import { focusBlank } from '@/lib/focus';
import { useMediaQuery } from '@/lib/media';
import { useOnline } from '@/lib/online';
import { cn } from '@/lib/utils';
import { POINTER_LIMIT } from '@lab/protocol/lengths';
import { asksLab, named, toggleLab } from '@lab/protocol/mentions';
import type { FollowUp } from '@lab/protocol/preferences';
import { type Pointer, splitAttachments } from '@lab/protocol/schemas';
import {
  useEffect,
  useEffectEvent,
  useImperativeHandle,
  useRef,
  useState,
  type ComponentProps,
  type Dispatch,
  type KeyboardEvent,
  type Ref,
  type SetStateAction,
  type SubmitEvent,
} from 'react';
import { flushSync } from 'react-dom';

const noQuotes: string[] = [];

const nobody: Speaker[] = [];

const ignoreQuotes = () => undefined;

const noCommandContext: CommandContext = {};

const deferred = {
  answer: { hint: 'Answer Lab’s question', label: 'Answer' },
  queue: { hint: 'Send after this answer', label: 'Send' },
  say: { hint: 'Send to everyone here', label: 'Send' },
  steer: { hint: 'Steer the current answer', label: 'Send' },
};

const sharedPlaceholder = 'Write a message…';

function deferral(answering: boolean, asking: boolean, followUp: FollowUp) {
  if (answering) {
    return deferred.answer;
  }

  return asking ? deferred[followUp] : deferred.say;
}

async function runCommand(command: Command) {
  try {
    const message = await command.run();

    if (message) {
      notify(message);
    }
  } catch (failure) {
    notifyError(failure instanceof Error ? failure.message : String(failure));
  }
}

export function Composer({
  answering = false,
  attachments: attached,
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
  onSkillChange,
  onStop,
  onSubmit,
  people = nobody,
  shared = false,
  othersHere = shared,
  placeholder = shared ? sharedPlaceholder : 'Ask anything…',
  quotes = noQuotes,
  running,
  skill,
  starters = false,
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
  onSkillChange?: (skill: string | undefined) => void;
  onStop?: () => void;
  onSubmit: (content: string) => void;
  othersHere?: boolean;
  people?: Speaker[];
  placeholder?: string;
  quotes?: string[];
  running?: boolean;
  shared?: boolean;
  skill?: string;
  starters?: boolean;
  submitting?: boolean;
  tips?: boolean;
}) {
  const answeringModel = useAnsweringModel(chosen);
  const [followUp] = usePreference('followUp');
  const [focused, setFocused] = useState(false);
  const field = useRef<HTMLTextAreaElement>(null);
  const marks = useRef<HTMLDivElement>(null);
  const touch = useMediaQuery('(pointer: coarse)');
  const online = useOnline();

  useImperativeHandle<HTMLTextAreaElement | null, HTMLTextAreaElement | null>(
    inputRef,
    () => field.current,
    []
  );

  const [pickingModel, setPickingModel] = useState(false);
  const [modelByCommand, setModelByCommand] = useState(false);

  const { model } = answeringModel;

  const modelName = useModelName(model);

  const switchComputer = useComputerSwitch(computer);

  const content = draft.trim();

  const { files: attachments, pointers } = splitAttachments(attached);

  const changeFiles = (change: SetStateAction<AttachedFile[]>) =>
    onAttachmentsChange((current) => {
      const { files, pointers: kept } = splitAttachments(current);

      return [
        ...(typeof change === 'function' ? change(files) : change),
        ...kept,
      ];
    });

  const changeDraft = (text: string) => {
    onDraftChange(text);

    if (named(text, pointers).length < pointers.length) {
      onAttachmentsChange((current) => {
        const { files, pointers: given } = splitAttachments(current);

        return [...files, ...named(text, given)];
      });
    }
  };

  const dictation = useDictation(onDraftChange);

  const empty =
    !content &&
    attachments.length === 0 &&
    skill === undefined &&
    !dictation.holding;

  const listening = dictation.state.kind === 'listening';

  const writing = dictation.state.kind === 'writing';

  const written = dictation.state.kind === 'written';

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

  const { hint, label } = deferral(answering, asking, followUp);

  const stoppable = running === true && onStop !== undefined;

  const deferring = stoppable && !empty;

  const intake = useAttachmentIntake({
    attachments,
    model,
    onAttachmentsChange: changeFiles,
  });

  useDroppedFiles((files) => void intake.addFiles(files));

  const waiting = submitting === true || intake.waiting;

  const unready = empty || waiting;

  const pending = pendingDelivery(dictation.state);

  const delivering = pending !== undefined;

  const blocked = unready || delivering;

  const senders = {
    background: onBackground,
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
      dictation.stop(delivery);
      return;
    }

    deliver(delivery);
  };

  const settle = useEffectEvent((delivery: Delivery) => {
    dictation.cancel();
    deliver(delivery);
  });

  useEffect(() => {
    if (pending && written && !waiting) {
      settle(pending);
    }
  }, [pending, waiting, written]);

  const onStarter = (prompt: string) => {
    flushSync(() => onDraftChange(prompt));
    focusBlank(field.current);
  };

  const onSkill = (name: string) => {
    onSkillChange?.(name);
    field.current?.focus();
  };

  const changeModel = () => {
    setModelByCommand(true);
    setPickingModel(true);
  };

  const { caret, onCaret, onLeave } = useCaret(draft);

  const skilled = onSkillChange !== undefined && !shared;

  const slash = useSlashMenu({
    caret,
    commands: commandsFor({
      ...commandContext,
      computer: switchComputer,
      model:
        onModelChange && modelName !== undefined
          ? { change: changeModel, name: modelName }
          : undefined,
    }),
    draft,
    focused,
    onCommand: (command) => void runCommand(command),
    onIdea:
      starters && !answering && commandContext.conversationId === undefined
        ? onStarter
        : undefined,
    onSkill: skilled ? onSkill : undefined,
  });

  const mentionable = shared ? people : undefined;

  const labels = mentionLabels(
    [...attachments, ...pointers].map(({ name }) => name),
    mentionable
  );

  const onPointer = (pointer: Pointer) => {
    const same = pointers.some(
      ({ id, kind, name }) =>
        id === pointer.id && kind === pointer.kind && name === pointer.name
    );

    if (same) {
      return;
    }

    if (pointers.length >= POINTER_LIMIT) {
      notifyError(`You can point at up to ${POINTER_LIMIT} things.`);
      return;
    }

    onAttachmentsChange((current) => [...current, pointer]);
  };

  const mentions = useMentionMenu({
    caret,
    chatId: commandContext.conversationId,
    draft,
    known: [...labels.keys()],
    onFile: (item) => {
      if (!intake.chosen.has(item.id)) {
        void intake.addItems([item]);
      }
    },
    onPointer,
    people: mentionable,
    shared: othersHere,
  });

  const menuRoom = slash.open || mentions.open ? caret?.room : undefined;

  const openWith = (key: '/' | '@') => {
    const box = field.current;

    if (!box) {
      return;
    }

    box.focus();

    const at = box.selectionEnd || draft.length;
    const gap = /\S$/.test(draft.slice(0, at)) ? ' ' : '';

    typeInto(box, `${gap}${key}`, at, at);
  };

  const onMention = () => openWith('@');

  const onSlash = () => openWith('/');

  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (slash.onKeyDown(event) || mentions.onKeyDown(event)) {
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
        send('submit');
      }
    }
  };

  const onFormSubmit = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    send('submit');
  };

  return (
    <form onSubmit={onFormSubmit} className='relative w-full'>
      <div
        className={cn(
          'relative flex flex-col rounded-3xl border bg-card shadow-sm',
          !menuRoom && 'focus-ring-within',
          menuRoom && (menuRoom.below ? 'rounded-b-none' : 'rounded-t-none')
        )}
        data-slot='composer-box'
      >
        <SlashMenu caret={caret} menu={slash} />
        <MentionMenu caret={caret} menu={mentions} />
        <ComposerQuotes onQuotesChange={onQuotesChange} quotes={quotes} />
        {skill !== undefined && (
          <ComposerSkill
            onRemove={() => onSkillChange?.(undefined)}
            skill={skill}
          />
        )}
        <AttachmentPreviews
          attachments={attachments}
          onAttachmentsChange={changeFiles}
          reading={intake.reading}
        />
        <div className='relative flex flex-col'>
          {labels.size > 0 && (
            <DraftMarks labels={labels} ref={marks} text={draft} />
          )}
          <AutosizeTextarea
            {...slash.textbox}
            {...mentions.textbox}
            aria-label='Message'
            className={cn(
              'relative max-h-72 resize-none bg-transparent px-5 pt-4 pb-2 leading-snug placeholder:text-muted-foreground',
              tips && 'placeholder:text-transparent',
              menuRoom && 'outline-none'
            )}
            maxRows={12}
            minRows={1}
            aria-description={tip}
            onBlur={() => {
              setFocused(false);
              onLeave();
            }}
            onChange={(event) => {
              if (listening) {
                dictation.onType();
              }

              changeDraft(event.target.value);
              onCaret(event.target);
            }}
            onFocus={() => setFocused(true)}
            onKeyDown={onKeyDown}
            onPaste={intake.onPaste}
            onScroll={({ currentTarget }) => {
              if (marks.current) {
                marks.current.scrollTop = currentTarget.scrollTop;
              }
            }}
            onSelect={({ currentTarget }) => onCaret(currentTarget)}
            placeholder={placeholder}
            ref={field}
            value={draft}
          />
          {tips && draft === '' && <Placeholder text={tip ?? placeholder} />}
        </div>
        <div className='flex items-center gap-2 px-3 pb-3 pointer-coarse:gap-3'>
          <AttachMenu
            blank={content === ''}
            background={
              onBackground && {
                disabled: blocked,
                run: () => send('background'),
              }
            }
            intake={intake}
            onMention={onMention}
            onSlash={content === '' || skilled ? onSlash : undefined}
            onStarter={
              starters && !answering && content === '' ? onStarter : undefined
            }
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
              <ModelPicker
                onChange={onModelChange}
                onCloseAutoFocus={(event) => {
                  if (modelByCommand) {
                    event.preventDefault();
                    field.current?.focus();
                  }
                }}
                onOpenChange={(open) => {
                  setModelByCommand((current) => current && !open);
                  setPickingModel(open);
                }}
                open={pickingModel}
                value={model}
              />
            )}
            {dictation.supported && (!drafting || listening || writing) && (
              <DictateButton
                listening={listening}
                onClick={listening ? () => dictation.stop() : dictation.start}
                writing={writing}
              />
            )}
            <SendOrStop
              aside={deferring}
              disabled={blocked}
              onStop={onStop}
              sending={submitting === true || delivering}
              stopping={stoppable}
            />
            {deferring && (
              <DraftAction disabled={blocked} hint={hint} type='submit'>
                {label}
              </DraftAction>
            )}
          </div>
        </div>
      </div>
      {submitting && !online && (
        <output className='mt-2 block px-4 text-sm text-muted-foreground'>
          You’re offline. Lab will send this when you’re back.
        </output>
      )}
      <NoModels />
      <ModelReplaced answering={answeringModel} />
    </form>
  );
}
