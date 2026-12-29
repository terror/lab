import { ModelPicker } from '@/components/composer/model-picker';
import { CopyAction } from '@/components/shared/copy-action';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { IconButton } from '@/components/ui/icon-button';
import { MessageFooter } from '@/components/ui/message';
import { AnswerActions } from '@/lib/chat/answer-actions';
import { plain } from '@/lib/chat/plain';
import { copyText } from '@/lib/clipboard';
import type { ModelChoice } from '@/lib/data/models';
import { useMoment } from '@/lib/feel/moment';
import { notifyError } from '@/lib/feel/notify';
import { usePhone } from '@/lib/media';
import { canShare, shareText } from '@/lib/share';
import { cn } from '@/lib/utils';
import {
  Copy,
  Ellipsis,
  GitFork,
  type LucideIcon,
  MessageSquarePlus,
  RotateCcw,
  ScrollText,
  Share,
  Shuffle,
  Square,
  TextQuote,
  Volume2,
} from 'lucide-react';
import {
  Fragment,
  type ReactNode,
  use,
  useEffect,
  useRef,
  useState,
} from 'react';

function useSpeech(text: string) {
  const [speaking, setSpeaking] = useState(false);
  const utterance = useRef<SpeechSynthesisUtterance | null>(null);

  useEffect(
    () => () => {
      if (utterance.current) {
        window.speechSynthesis.cancel();
      }
    },
    []
  );

  const stop = () => {
    window.speechSynthesis.cancel();
    utterance.current = null;
    setSpeaking(false);
  };

  const speak = () => {
    window.speechSynthesis.cancel();

    const next = new SpeechSynthesisUtterance(
      plain(text.replace(/```[\s\S]*?```/g, ' '))
    );

    const done = () => {
      if (utterance.current === next) {
        utterance.current = null;
        setSpeaking(false);
      }
    };

    next.addEventListener('end', done);
    next.addEventListener('error', done);

    utterance.current = next;
    setSpeaking(true);
    window.speechSynthesis.speak(next);
  };

  return { speak, speaking, stop };
}

export type Retry = (model?: ModelChoice) => void;

function RetryMenu({
  model,
  onRetry,
}: {
  model: ModelChoice | undefined;
  onRetry: Retry;
}) {
  const [turns, setTurns] = useState(0);
  const spins = useMoment('retry.spin').on;

  const retry = (next?: ModelChoice) => {
    setTurns((count) => count + 1);
    onRetry(next);
  };

  return (
    <ModelPicker
      again={() => retry()}
      onChange={retry}
      trigger={
        <IconButton label='Retry'>
          <RotateCcw
            key={turns}
            aria-hidden='true'
            className={cn(
              'size-4',
              turns > 0 && spins && 'motion-safe:animate-retry'
            )}
          />
        </IconButton>
      }
      value={model}
    />
  );
}

function RetryFailed({
  model,
  onRetry,
}: {
  model: ModelChoice | undefined;
  onRetry: Retry;
}) {
  return (
    <>
      <Button onClick={() => onRetry()} variant='secondary'>
        <RotateCcw aria-hidden='true' />
        Retry
      </Button>
      <ModelPicker
        onChange={onRetry}
        trigger={
          <IconButton label='Retry with another model'>
            <Shuffle aria-hidden='true' className='size-4' />
          </IconButton>
        }
        value={model}
      />
    </>
  );
}

type Action = {
  icon: LucideIcon;
  label: string;
  movesFocus?: boolean;
  onSelect: () => void;
};

function MoreMenu({ groups }: { groups: Action[][] }) {
  const waiting = useRef<(() => void) | null>(null);

  const choose = ({ movesFocus, onSelect }: Action) => {
    if (movesFocus) {
      waiting.current = onSelect;
    } else {
      onSelect();
    }
  };

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <IconButton label='More'>
          <Ellipsis aria-hidden='true' className='size-4' />
        </IconButton>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        onCloseAutoFocus={(event) => {
          if (waiting.current) {
            event.preventDefault();
            waiting.current();
            waiting.current = null;
          }
        }}
      >
        {groups.map((actions, index) => (
          <Fragment key={index}>
            {index > 0 && <DropdownMenuSeparator />}
            {actions.map((action) => (
              <DropdownMenuItem
                key={action.label}
                onSelect={() => choose(action)}
              >
                <action.icon aria-hidden='true' />
                {action.label}
              </DropdownMenuItem>
            ))}
          </Fragment>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function MessageActions({
  end,
  entryId,
  failed,
  latest,
  model,
  onRetry,
  text,
  versions,
}: {
  end?: number;
  entryId?: number;
  failed: boolean;
  latest: boolean;
  model: ModelChoice | undefined;
  onRetry: Retry | undefined;
  text: string;
  versions: ReactNode;
}) {
  const phone = usePhone();
  const { onFork, onQuote, onSide, onViewRun } = use(AnswerActions);
  const { speak, speaking, stop } = useSpeech(text);
  const [retrying, setRetrying] = useState(false);

  const folded = phone && !latest && !failed;

  const copy = () => {
    copyText(text).catch((error: Error) => notifyError(error.message));
  };

  const groups = [
    [
      folded && text && { icon: Copy, label: 'Copy', onSelect: copy },
      folded &&
        onRetry && {
          icon: RotateCcw,
          label: 'Retry',
          movesFocus: true,
          onSelect: () => setRetrying(true),
        },
    ],
    [
      text &&
        onSide &&
        end !== undefined && {
          icon: MessageSquarePlus,
          label: 'Side chat',
          movesFocus: true,
          onSelect: () => onSide(end, text),
        },
      onFork &&
        end !== undefined && {
          icon: GitFork,
          label: 'Fork from here',
          onSelect: () => onFork({ entryId: end, kind: 'fork' }),
        },
    ],
    [
      text &&
        phone &&
        canShare && {
          icon: Share,
          label: 'Share',
          onSelect: () => shareText(text),
        },
      text &&
        !speaking &&
        'speechSynthesis' in window && {
          icon: Volume2,
          label: 'Read aloud',
          onSelect: speak,
        },
    ],
    [
      onViewRun &&
        entryId !== undefined && {
          icon: ScrollText,
          label: 'View trace',
          onSelect: () => onViewRun(entryId),
        },
    ],
  ]
    .map((actions): Action[] =>
      actions.filter((action) => typeof action === 'object')
    )
    .filter((actions) => actions.length > 0);

  const RetryAction = failed ? RetryFailed : RetryMenu;

  return (
    <MessageFooter className='gap-0.5 px-0 pointer-coarse:gap-4'>
      <div
        className={cn(
          'flex items-center gap-0.5 transition-opacity pointer-coarse:gap-3',
          !latest && !speaking && 'hover-reveal group-hover/message:opacity-100'
        )}
      >
        {!folded && text && <CopyAction text={text} />}
        {!folded && onRetry && <RetryAction model={model} onRetry={onRetry} />}
        {groups.length > 0 && <MoreMenu groups={groups} />}
        {speaking && (
          <Button
            aria-label='Stop reading'
            onClick={stop}
            size='sm'
            variant='secondary'
          >
            <Square aria-hidden='true' className='size-3 fill-current' />
            Stop
          </Button>
        )}
        {text && onQuote && (
          <Button onClick={() => onQuote(text)} size='sm' variant='ghost'>
            <TextQuote aria-hidden='true' />
            Quote in main chat
          </Button>
        )}
      </div>
      {folded && onRetry && (
        <ModelPicker
          again={() => onRetry()}
          onChange={onRetry}
          onOpenChange={setRetrying}
          open={retrying}
          trigger={null}
          value={model}
        />
      )}
      {versions && <div className='ml-auto'>{versions}</div>}
    </MessageFooter>
  );
}
