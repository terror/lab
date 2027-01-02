import { useAttachmentIntake } from '@/components/composer/attachment-intake';
import { AttachmentPreviews } from '@/components/composer/attachment-previews';
import { typeInto, useCaret } from '@/components/composer/caret';
import {
  type Command,
  type CommandContext,
  commandsFor,
} from '@/components/composer/commands';
import { useDroppedFiles } from '@/components/composer/composer-drop';
import { ComposerQuotes } from '@/components/composer/composer-quotes';
import { ComposerSkill } from '@/components/composer/composer-skill';
import {
  Placeholder,
  useComposerTip,
} from '@/components/composer/composer-tip';
import { ComposerToolbar } from '@/components/composer/composer-toolbar';
import type { ComputerPicker } from '@/components/composer/computer-picker';
import { DraftMarks } from '@/components/composer/draft-marks';
import { draftPointers } from '@/components/composer/draft-pointers';
import {
  MentionMenu,
  useMentionMenu,
} from '@/components/composer/mention-menu';
import { ModelReplaced } from '@/components/composer/model-replaced';
import { NoModels } from '@/components/composer/no-models';
import { SlashMenu, useSlashMenu } from '@/components/composer/slash-menu';
import { useDelivery } from '@/components/composer/use-delivery';
import { AutosizeTextarea } from '@/components/ui/autosize-textarea';
import { type Speaker, mentionLabels } from '@/lib/chat/speakers';
import { composing } from '@/lib/composing';
import type { Attachment } from '@/lib/data/attachments';
import { useComputerSwitch } from '@/lib/data/computer';
import type { DraftId } from '@/lib/data/drafts';
import {
  type ModelChoice,
  useAnsweringModel,
  useModelName,
} from '@/lib/data/models';
import { notify, notifyError } from '@/lib/feel/notify';
import { focusBlank } from '@/lib/focus';
import { useTouch } from '@/lib/media';
import { useOnline } from '@/lib/online';
import { cn } from '@/lib/utils';
import { asksLab, toggleLab } from '@lab/protocol/mentions';
import {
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

const ignoreQuotes = () => undefined;

const noCommandContext: CommandContext = {};

type ModelMenu = { by: 'button' | 'command'; open: boolean };

const sharedPlaceholder = 'Write a message…';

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
  draftId,
  inputRef,
  model: chosen,
  onAttachmentsChange,
  onBackground,
  onDraftChange,
  onEditLast,
  onModelChange,
  onQuotesChange = ignoreQuotes,
  onSkillChange,
  onStop,
  onSubmit,
  people,
  othersHere = people !== undefined,
  placeholder = people ? sharedPlaceholder : 'Ask anything…',
  quotes = noQuotes,
  running = false,
  skill,
  starters = false,
  submitting = false,
  tips = false,
}: {
  answering?: boolean;
  attachments: Attachment[];
  commandContext?: CommandContext;
  computer?: ComponentProps<typeof ComputerPicker>;
  draft: string;
  draftId: DraftId;
  inputRef?: Ref<HTMLTextAreaElement>;
  model: ModelChoice | undefined;
  onAttachmentsChange: Dispatch<SetStateAction<Attachment[]>>;
  onBackground?: (content: string) => void;
  onDraftChange: Dispatch<SetStateAction<string>>;
  onEditLast?: () => void;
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
  skill?: string;
  starters?: boolean;
  submitting?: boolean;
  tips?: boolean;
}) {
  const shared = people !== undefined;

  const answeringModel = useAnsweringModel(chosen);
  const [focused, setFocused] = useState(false);
  const field = useRef<HTMLTextAreaElement>(null);
  const marks = useRef<HTMLDivElement>(null);
  const touch = useTouch();
  const online = useOnline();

  useImperativeHandle<HTMLTextAreaElement | null, HTMLTextAreaElement | null>(
    inputRef,
    () => field.current,
    []
  );

  const [modelMenu, setModelMenu] = useState<ModelMenu>({
    by: 'button',
    open: false,
  });

  const { model } = answeringModel;

  const modelName = useModelName(model);

  const switchComputer = useComputerSwitch(computer);

  const content = draft.trim();

  const {
    changeDraft,
    changeFiles,
    files: attachments,
    point,
    pointers,
  } = draftPointers({ attached, onAttachmentsChange, onDraftChange });

  const intake = useAttachmentIntake({
    attachments,
    draftId,
    model,
    onAttachmentsChange: changeFiles,
  });

  useDroppedFiles((files, source) => void intake.addFiles(files, source));

  const delivery = useDelivery({
    blank: !content && attachments.length === 0 && skill === undefined,
    intake,
    onDraftChange,
    senders: {
      background: onBackground && (() => onBackground(content)),
      submit: () => onSubmit(content),
    },
    submitting,
  });

  const { blocked, dictation, send } = delivery;

  const watching = tips && focused && !touch;

  const tip = useComposerTip(
    watching,
    draft === '' &&
      attachments.length === 0 &&
      !running &&
      !submitting &&
      !dictation.listening
  );

  const onStarter = (prompt: string) => {
    flushSync(() => onDraftChange(prompt));
    focusBlank(field.current);
  };

  const onSkill = (name: string) => {
    onSkillChange?.(name);
    field.current?.focus();
  };

  const changeModel = () => setModelMenu({ by: 'command', open: true });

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

  const labels = mentionLabels(
    [...attachments, ...pointers].map(({ name }) => name),
    people
  );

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
    onPointer: point,
    people,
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

  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (slash.onKeyDown(event) || mentions.onKeyDown(event)) {
      return;
    }

    const command = event.metaKey || event.ctrlKey;

    const { selectionEnd, selectionStart, value } = event.currentTarget;

    if (
      event.key === 'ArrowUp' &&
      onEditLast &&
      value === '' &&
      attachments.length === 0 &&
      intake.reading.length === 0 &&
      quotes.length === 0 &&
      skill === undefined &&
      !(command || event.altKey || event.shiftKey) &&
      !composing(event)
    ) {
      event.preventDefault();
      onEditLast();
      return;
    }

    if (
      event.key === 'Enter' &&
      event.altKey &&
      onBackground &&
      !composing(event)
    ) {
      event.preventDefault();
      send('background');
      return;
    }

    if (
      event.key === 'Enter' &&
      !event.shiftKey &&
      !composing(event) &&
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
              'relative max-h-72 resize-none bg-transparent px-5 pt-4 pb-2 leading-snug bidi-plaintext placeholder:text-muted-foreground',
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
              if (dictation.listening && !dictation.holding) {
                dictation.cancel();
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
        <ComposerToolbar
          answering={answering}
          asking={!shared || asksLab(content)}
          attach={{
            background: onBackground && {
              disabled: blocked,
              run: () => send('background'),
            },
            blank: content === '',
            intake,
            onMention: () => openWith('@'),
            onSlash:
              content === '' || skilled ? () => openWith('/') : undefined,
            onStarter:
              starters && !answering && content === '' ? onStarter : undefined,
          }}
          computer={computer}
          delivery={delivery}
          model={
            onModelChange && {
              onChange: onModelChange,
              onCloseAutoFocus: (event) => {
                if (modelMenu.by === 'command') {
                  event.preventDefault();
                  field.current?.focus();
                }
              },
              onOpenChange: (open) =>
                setModelMenu(({ by }) => ({ by: open ? 'button' : by, open })),
              open: modelMenu.open,
              value: model,
            }
          }
          onStop={onStop}
          onToggleLab={() => onDraftChange(toggleLab)}
          running={running}
          shared={shared}
        />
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
