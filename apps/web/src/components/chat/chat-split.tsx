import type { PaneRoom } from '@/components/chat/pane-room';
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
import { AnimatePresence, usePresence } from 'motion/react';
import { type ReactNode, useState } from 'react';

export type Pane = {
  content: ReactNode;
  description: string;
  onClose: () => void;
  title: string;
};

function PaneSheet({ open, pane }: { open: boolean; pane: Pane | undefined }) {
  const [last, setLast] = useState(pane);

  if (pane && pane.title !== last?.title) {
    setLast(pane);
  }

  const named = pane ?? last;

  return (
    <Sheet
      onOpenChange={(shown) => {
        if (!shown) {
          pane?.onClose();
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
        <SheetTitle className='sr-only'>{named?.title}</SheetTitle>
        <SheetDescription className='sr-only'>
          {named?.description}
        </SheetDescription>
        {pane?.content}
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
  pane,
  room: { beside, desktop, setSplit },
}: {
  app: ReactNode;
  children: ReactNode;
  pane: Pane | undefined;
  room: PaneRoom;
}) {
  const open = pane !== undefined;

  const shown = open && beside === true;

  return (
    <>
      <ResizablePanelGroup
        className='max-md:touch-auto!'
        elementRef={setSplit}
        orientation='horizontal'
      >
        <ResizablePanel
          className='flex flex-col max-md:touch-auto!'
          id='chat'
          minSize='40%'
        >
          {children}
        </ResizablePanel>
        {desktop && (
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
                {shown && pane.content}
              </BesidePanel>
            )}
          </AnimatePresence>
        )}
      </ResizablePanelGroup>
      <PaneSheet open={open && beside === false} pane={pane} />
    </>
  );
}
