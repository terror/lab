import { Button } from '@/components/ui/button';
import { IconButton } from '@/components/ui/icon-button';
import { Kbd } from '@/components/ui/kbd';
import { LabMark } from '@/components/ui/lab-mark';
import { Spinner } from '@/components/ui/spinner';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import { fade, spring } from '@/lib/feel/motion';
import { useMediaQuery } from '@/lib/media';
import { cn } from '@/lib/utils';
import { ArrowUp, Mic, Square } from 'lucide-react';
import { AnimatePresence, m } from 'motion/react';
import {
  type ComponentProps,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';

const SENDING_DELAY_MS = 150;

export function DictateButton({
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

export function AskLabButton({
  asking,
  onToggle,
}: {
  asking: boolean;
  onToggle: () => void;
}) {
  return (
    <Button
      aria-pressed={asking}
      className='rounded-full aria-pressed:border-transparent aria-pressed:bg-status-live-wash aria-pressed:text-status-live-ink'
      onClick={({ currentTarget }) => {
        onToggle();
        currentTarget.form?.querySelector('textarea')?.focus();
      }}
      size='sm'
      type='button'
      variant='outline'
    >
      <LabMark className='size-4' />
      Ask Lab
    </Button>
  );
}

export function DraftAction({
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
  sending: {
    glyph: <Spinner />,
    label: 'Send',
    type: 'submit',
  },
  stop: {
    glyph: <Square aria-hidden='true' className='size-3 fill-current' />,
    label: 'Stop',
    type: 'button',
  },
} as const;

function sendMode(stopping: boolean, slow: boolean) {
  if (stopping) {
    return 'stop';
  }

  return slow ? 'sending' : 'send';
}

export function SendOrStop({
  aside,
  disabled,
  onStop,
  sending,
  stopping,
}: {
  aside: boolean;
  disabled: boolean;
  onStop: (() => void) | undefined;
  sending: boolean;
  stopping: boolean;
}) {
  const [slow, setSlow] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => setSlow(sending), SENDING_DELAY_MS);

    return () => clearTimeout(timer);
  }, [sending]);

  const mode = sendMode(stopping, slow);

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
      aria-busy={sending && !stopping}
      aria-label={label}
      className='rounded-full disabled:opacity-100'
      disabled={!stopping && disabled}
      onClick={stopping ? onStop : undefined}
      size='icon'
      type={type}
      variant={aside ? 'secondary' : 'default'}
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
