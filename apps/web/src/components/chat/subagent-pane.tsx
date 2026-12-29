import { PaneStepper } from '@/components/chat/pane-stepper';
import { laneState, states, type Subagent } from '@/components/tools/delegate';
import { IconButton } from '@/components/ui/icon-button';
import {
  ResizableHandle,
  ResizablePanel,
  ResizablePanelGroup,
} from '@/components/ui/resizable';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetTitle,
} from '@/components/ui/sheet';
import { StatusIcon } from '@/components/ui/status-icon';
import type { Progress, Results } from '@/lib/chat/tool-results';
import { cn } from '@/lib/utils';
import { readDetails } from '@lab/protocol/details';
import { Lock, X } from 'lucide-react';
import { AnimatePresence, usePresence } from 'motion/react';
import type { ReactNode } from 'react';

import type { PaneRoom } from './pane-room';

type Lanes = { active: boolean; lanes: Subagent[] };

const footers = {
  done: 'Read-only. Lab has this subagent’s report.',
  failed: 'Read-only. No report reached Lab.',
  running: 'Read-only. Lab reads this subagent’s report when it finishes.',
  stopped: 'Read-only. This subagent stopped before it reported.',
};

function holding(
  agent: number,
  calls: Iterable<{ details?: unknown }>
): Subagent[] | undefined {
  return [...calls]
    .map(({ details }) => readDetails('delegate', details)?.subagents)
    .find((lanes) => lanes?.some(({ id }) => id === agent));
}

export function lanesOf(
  agent: number,
  results: Results,
  progress: Progress
): Lanes {
  const settled = holding(agent, results.values());

  if (settled) {
    return { active: false, lanes: settled };
  }

  return { active: true, lanes: holding(agent, progress.values()) ?? [] };
}

export function SubagentPane({
  agent,
  children,
  lanes: { active, lanes },
  onClose,
  onOpen,
}: {
  agent: number;
  children: ReactNode;
  lanes: Lanes;
  onClose: () => void;
  onOpen: (agent: number) => void;
}) {
  const index = lanes.findIndex(({ id }) => id === agent);

  const lane = lanes[index];

  const state = lane && laneState(lane.status, active);

  return (
    <section
      aria-label='Subagent'
      className='flex h-full min-h-0 flex-col bg-background'
    >
      <header className='flex shrink-0 flex-col border-b py-2 pr-2 pl-4'>
        <div className='flex h-8 items-center gap-2'>
          {state && <StatusIcon status={state} />}
          <h2 className='min-w-0 truncate text-sm font-medium'>
            {lane?.title ?? 'Subagent'}
          </h2>
          <IconButton
            className='ml-auto'
            label='Close'
            onClick={onClose}
            size='icon-sm'
          >
            <X aria-hidden='true' />
          </IconButton>
        </div>
        <div
          className={cn(
            'flex h-7 items-center gap-1 text-xs whitespace-nowrap text-muted-foreground',
            state && 'pl-6'
          )}
        >
          {state && (
            <span className={cn(state === 'failed' && 'text-destructive')}>
              {states[state].label}
            </span>
          )}
          <span className='truncate'>{state && '· '}Subagent of this chat</span>
          <PaneStepper
            count={lanes.length}
            index={index}
            name='subagent'
            onStep={(next) => {
              const opened = lanes[next]?.id;

              if (opened !== undefined) {
                onOpen(opened);
              }
            }}
          />
        </div>
      </header>
      <div className='flex min-h-0 flex-1 flex-col'>{children}</div>
      <footer className='flex shrink-0 items-center gap-2 border-t px-4 py-3 text-xs text-muted-foreground'>
        <Lock aria-hidden='true' className='size-3.5 shrink-0' />
        {state ? footers[state] : 'Read-only.'}
      </footer>
    </section>
  );
}

function PaneSheet({
  description,
  onClose,
  open,
  pane,
  title,
}: {
  description: string;
  onClose: () => void;
  open: boolean;
  pane: ReactNode;
  title: string;
}) {
  return (
    <Sheet
      onOpenChange={(shown) => {
        if (!shown) {
          onClose();
        }
      }}
      open={open}
    >
      <SheetContent
        className='top-11 gap-0 overflow-hidden rounded-t-2xl bg-background p-0'
        onOpenAutoFocus={(event) => {
          event.preventDefault();

          if (event.currentTarget instanceof HTMLElement) {
            event.currentTarget.focus();
          }
        }}
        showCloseButton={false}
        side='bottom'
      >
        <SheetTitle className='sr-only'>{title}</SheetTitle>
        <SheetDescription className='sr-only'>{description}</SheetDescription>
        {pane}
      </SheetContent>
    </Sheet>
  );
}

function BesidePanel({
  children,
  id,
  size,
}: {
  children: ReactNode;
  id: string;
  size: number | string;
}) {
  const [present, remove] = usePresence();

  return (
    <>
      <ResizableHandle />
      <ResizablePanel
        className='overflow-hidden!'
        data-beside={present ? 'open' : 'closed'}
        defaultSize={size}
        id={id}
        inert={!present}
        minSize={360}
        onAnimationEnd={({ currentTarget, target }) => {
          if (!present && target === currentTarget) {
            remove();
          }
        }}
      >
        <div className='h-full min-w-90'>{children}</div>
      </ResizablePanel>
    </>
  );
}

export function ChatSplit({
  app,
  children,
  description,
  onClose,
  pane,
  room: { beside, desktop, setSplit },
  title,
}: {
  app: ReactNode;
  children: ReactNode;
  description: string;
  onClose: () => void;
  pane: ReactNode;
  room: PaneRoom;
  title: string;
}) {
  const open = Boolean(pane);

  const sheet = (
    <PaneSheet
      description={description}
      onClose={onClose}
      open={open && beside === false}
      pane={pane}
      title={title}
    />
  );

  if (!desktop) {
    return (
      <>
        {children}
        {sheet}
      </>
    );
  }

  const shown = open && beside === true;

  return (
    <>
      <ResizablePanelGroup elementRef={setSplit} orientation='horizontal'>
        <ResizablePanel className='flex flex-col' id='chat' minSize='40%'>
          {children}
        </ResizablePanel>
        <AnimatePresence initial={false}>
          {(app || shown) && (
            <BesidePanel
              key='beside'
              id={app ? 'app' : 'pane'}
              size={app ? '50%' : 440}
            >
              {app && (
                <div className='h-full' hidden={shown}>
                  {app}
                </div>
              )}
              {shown && pane}
            </BesidePanel>
          )}
        </AnimatePresence>
      </ResizablePanelGroup>
      {sheet}
    </>
  );
}
