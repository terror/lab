import { ModelPicker } from '@/components/composer/model-picker';
import { CopyAction } from '@/components/shared/copy-action';
import { Button } from '@/components/ui/button';
import { IconButton } from '@/components/ui/icon-button';
import { MessageFooter } from '@/components/ui/message';
import { withoutCitations } from '@/lib/chat/citations';
import { ViewRun } from '@/lib/chat/view-run';
import type { ModelChoice } from '@/lib/data/models';
import { useMoment } from '@/lib/feel/moment';
import { usePhone } from '@/lib/media';
import { canShare, shareText } from '@/lib/share';
import { cn } from '@/lib/utils';
import {
  GitFork,
  MessageSquarePlus,
  RotateCcw,
  ScrollText,
  Share,
  Shuffle,
  Square,
  TextQuote,
  Volume2,
} from 'lucide-react';
import { type ReactNode, use, useEffect, useRef, useState } from 'react';

function plain(markdown: string) {
  return withoutCitations(markdown)
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/!?\[([^\]]*)\]\((?:[^()]|\([^()]*\))*\)/g, '$1')
    .replace(/^[ \t]*(?:[*_-][ \t]*){3,}$/gm, '')
    .replace(/^[ \t]*\|[ \t|:-]+$/gm, '')
    .replace(/^[ \t]*\|.*\|[ \t]*$/gm, (row) => row.replaceAll('|', ''))
    .replace(/^[ \t]*(?:>[ \t]*|(?:#{1,6}|[*+-])[ \t]+)+/gm, '')
    .replace(/(`+)(.+?)\1/g, '$2')
    .replace(/(\*\*|~~)(?=\S)(.+?)(?<=\S)\1/g, '$2')
    .replace(/\*(?=\S)(.+?)(?<=\S)\*/g, '$1')
    .replace(/(?<!\w)(_{1,2})(?=\S)(.+?)(?<=\S)\1(?!\w)/g, '$2');
}

function SpeakAction({ text }: { text: string }) {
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

  const toggle = () => {
    window.speechSynthesis.cancel();

    if (speaking) {
      utterance.current = null;
      setSpeaking(false);

      return;
    }

    const next = new SpeechSynthesisUtterance(plain(text));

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

  return (
    <IconButton
      label={speaking ? 'Stop reading' : 'Read aloud'}
      onClick={toggle}
    >
      {speaking ? (
        <Square aria-hidden='true' className='size-3.5 fill-current' />
      ) : (
        <Volume2 aria-hidden='true' className='size-4' />
      )}
    </IconButton>
  );
}

export type Retry = (model?: ModelChoice) => void;

function RetryActions({
  model,
  onRetry,
  spin,
}: {
  model: ModelChoice | undefined;
  onRetry: Retry;
  spin: boolean;
}) {
  const [turns, setTurns] = useState(0);
  const spins = useMoment('retry.spin').on;

  return (
    <>
      <IconButton
        label='Retry'
        onClick={() => {
          setTurns((count) => count + 1);
          onRetry();
        }}
      >
        <RotateCcw
          key={turns}
          aria-hidden='true'
          className={cn(
            'size-4',
            turns > 0 && spin && spins && 'motion-safe:animate-retry'
          )}
        />
      </IconButton>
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

export function MessageActions({
  entryId,
  latest,
  model,
  onFork,
  onQuote,
  onRetry,
  onSide,
  spin,
  text,
  versions,
}: {
  entryId?: number;
  latest: boolean;
  model: ModelChoice | undefined;
  onFork?: () => void;
  onQuote?: (text: string) => void;
  onRetry: Retry | undefined;
  onSide?: (text: string) => void;
  spin: boolean;
  text: string;
  versions: ReactNode;
}) {
  const phone = usePhone();
  const viewRun = use(ViewRun);

  return (
    <MessageFooter className='gap-0.5 px-0 pointer-coarse:gap-4'>
      {versions}
      <div
        className={cn(
          'flex items-center gap-0.5 transition-opacity pointer-coarse:gap-3',
          !latest && 'hover-reveal group-hover/message:opacity-100'
        )}
      >
        {text && <CopyAction text={text} />}
        {text && phone && canShare && (
          <IconButton label='Share' onClick={() => shareText(text)}>
            <Share aria-hidden='true' className='size-4' />
          </IconButton>
        )}
        {text && 'speechSynthesis' in window && <SpeakAction text={text} />}
        {onRetry && (
          <RetryActions model={model} onRetry={onRetry} spin={spin} />
        )}
        {text && onSide && (
          <IconButton label='Side chat' onClick={() => onSide(text)}>
            <MessageSquarePlus aria-hidden='true' className='size-4' />
          </IconButton>
        )}
        {onFork && (
          <IconButton label='Fork from here' onClick={onFork}>
            <GitFork aria-hidden='true' className='size-4' />
          </IconButton>
        )}
        {viewRun && entryId !== undefined && (
          <IconButton label='View trace' onClick={() => viewRun(entryId)}>
            <ScrollText aria-hidden='true' className='size-4' />
          </IconButton>
        )}
        {text && onQuote && (
          <Button onClick={() => onQuote(text)} size='sm' variant='ghost'>
            <TextQuote aria-hidden='true' />
            Quote in main chat
          </Button>
        )}
      </div>
    </MessageFooter>
  );
}
