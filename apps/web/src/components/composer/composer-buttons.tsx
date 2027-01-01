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
import { useTouch } from '@/lib/media';
import { cn } from '@/lib/utils';
import { useQueryClient } from '@tanstack/react-query';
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

const DOUBLE_TAP_MS = 400;

const sentKey = ['sent'];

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
  ...props
}: ComponentProps<typeof Button> & { hint: string }) {
  const touch = useTouch();

  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button size='sm' {...props} />
      </TooltipTrigger>
      <TooltipContent>
        {hint}
        {!touch && <Kbd>↵</Kbd>}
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

  const queryClient = useQueryClient();

  useEffect(() => {
    if (sending) {
      queryClient.setQueryData(sentKey, performance.now());
    }

    const timer = setTimeout(() => setSlow(sending), SENDING_DELAY_MS);

    return () => clearTimeout(timer);
  }, [queryClient, sending]);

  const mode = sendMode(stopping, slow);

  const { glyph, label, type } = actions[mode];

  const button = useRef<HTMLButtonElement>(null);

  useLayoutEffect(() => {
    if (!stopping && document.activeElement === button.current) {
      button.current?.form?.querySelector('textarea')?.focus();
    }
  }, [stopping]);

  const stop = () => {
    const sent = queryClient.getQueryData<number>(sentKey) ?? -Infinity;

    if (performance.now() - sent >= DOUBLE_TAP_MS) {
      onStop?.();
    }
  };

  return (
    <Button
      ref={button}
      aria-busy={sending && !stopping}
      aria-label={label}
      className='rounded-full disabled:opacity-100'
      disabled={!stopping && disabled}
      onClick={stopping ? stop : undefined}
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
