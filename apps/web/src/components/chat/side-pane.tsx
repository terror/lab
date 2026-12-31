import type { Pane } from '@/components/chat/chat-split';
import { PaneStepper } from '@/components/chat/pane-stepper';
import { answerEnd, rowAt } from '@/components/chat/shown-rows';
import { SideStart } from '@/components/chat/side-start';
import { SideThread } from '@/components/chat/side-thread';
import type { useTranscript } from '@/components/chat/transcript-state';
import { ComposerDrop } from '@/components/composer/composer-drop';
import { OpenSubagent } from '@/components/tools/delegate';
import { IconButton } from '@/components/ui/icon-button';
import type { Row } from '@/lib/chat/rows';
import type { Side } from '@/lib/data/branches';
import { useKeepChat } from '@/lib/data/chat-changes';
import { useChatTitle } from '@/lib/data/chat-title';
import { useConversationSummary } from '@/lib/data/conversations';
import type { ModelChoice } from '@/lib/data/models';
import { Maximize2, MessageSquare, X } from 'lucide-react';
import { type ReactNode, useCallback, useMemo, useState } from 'react';

const newTitle = 'New side chat';

function SidePane({
  children,
  onClose,
  onKeep,
  stepper,
  title,
}: {
  children: ReactNode;
  onClose: () => void;
  onKeep?: () => void;
  stepper?: ReactNode;
  title: string;
}) {
  return (
    <section
      aria-label='Side chat'
      className='relative z-20 flex h-full min-h-0 flex-col bg-background'
    >
      <ComposerDrop>
        <header className='flex shrink-0 flex-col border-b py-2 pr-2 pl-4'>
          <div className='flex h-8 items-center gap-2'>
            <MessageSquare
              aria-hidden='true'
              className='size-3.5 shrink-0 text-muted-foreground'
            />
            <h2 className='min-w-0 truncate text-sm font-medium'>{title}</h2>
            <span className='ml-auto flex items-center pointer-coarse:gap-3'>
              {onKeep && (
                <IconButton
                  label='Open as its own chat'
                  onClick={onKeep}
                  size='icon-sm'
                >
                  <Maximize2 aria-hidden='true' />
                </IconButton>
              )}
              <IconButton label='Close' onClick={onClose} size='icon-sm'>
                <X aria-hidden='true' />
              </IconButton>
            </span>
          </div>
          <div className='flex h-7 items-center gap-1 pl-6 text-xs whitespace-nowrap text-muted-foreground'>
            <span className='truncate'>Side chat of this chat</span>
            {stepper}
          </div>
        </header>
        <div className='flex min-h-0 flex-1 flex-col'>{children}</div>
      </ComposerDrop>
    </section>
  );
}

function KeptSide({
  answer,
  chat,
  id,
  onClose,
  onOpen,
  onQuote,
  sides,
}: {
  answer: string | undefined;
  chat: number;
  id: number;
  onClose: () => void;
  onOpen: (id: number) => void;
  onQuote: (text: string) => void;
  sides: readonly Side[];
}) {
  const title = useChatTitle(id);

  const keep = useKeepChat(id);

  const index = sides.findIndex((side) => side.id === id);

  return (
    <SidePane
      onClose={onClose}
      onKeep={() => keep.mutate()}
      stepper={
        <PaneStepper
          count={sides.length}
          index={index}
          name='side chat'
          onStep={(next) => {
            const side = sides[next];

            if (side) {
              onOpen(side.id);
            }
          }}
        />
      }
      title={title ?? newTitle}
    >
      <SideThread
        answer={answer}
        chat={chat}
        id={id}
        listed={sides[index]?.title}
        onQuote={onQuote}
      />
    </SidePane>
  );
}

const noSides: readonly Side[] = [];

function placeSides(
  sides: readonly Side[],
  keyed: ReturnType<typeof useTranscript>['keyed']
) {
  const placed = new Map<Row, Side[]>();

  for (const side of sides) {
    const row = rowAt(keyed, side.after)?.row;

    if (
      row?.kind === 'assistant' &&
      row.state === 'saved' &&
      answerEnd(row) >= side.after
    ) {
      placed.set(row, [...(placed.get(row) ?? []), side]);
    }
  }

  return placed;
}

export function useSidePane({
  app,
  beside,
  id,
  model,
  onQuote,
  onSide,
  side,
  transcript: { keyed, last, live },
}: {
  app: string | undefined;
  beside: boolean | undefined;
  id: number;
  model: ModelChoice | undefined;
  onQuote: (text: string) => void;
  onSide: ((side: number | undefined) => void) | undefined;
  side: number | undefined;
  transcript: ReturnType<typeof useTranscript>;
}) {
  const summary = useConversationSummary(id);

  const [fresh, setFresh] = useState<{
    after: number;
    quotes: string[];
  }>();

  const [from, setFrom] = useState({ app, side });

  if (app !== from.app || side !== from.side) {
    setFrom({ app, side });

    if (side !== undefined || (app !== undefined && app !== from.app)) {
      setFresh(undefined);
    }
  }

  const sides = summary.data?.sides ?? noSides;

  const placed = useMemo(() => placeSides(sides, keyed), [keyed, sides]);

  const open = useCallback(
    (next: number | undefined) => {
      setFresh(undefined);
      onSide?.(next);
    },
    [onSide]
  );

  const opener = useMemo(
    () => onSide && { open, shown: side },
    [onSide, open, side]
  );

  const startable =
    onSide !== undefined &&
    summary.data?.owned !== false &&
    !summary.data?.shared;

  const start = useCallback(
    (after: number, text?: string) => {
      const added = text === undefined ? [] : [text];

      setFresh((current) => ({
        after,
        quotes:
          current?.after === after
            ? [...current.quotes.filter((quote) => quote !== text), ...added]
            : added,
      }));

      onSide?.(undefined);
    },
    [onSide]
  );

  const sideOf = (root: Element) => {
    const key =
      root.closest('[data-chat=main]') &&
      root.closest<HTMLElement>('[data-message-id]')?.dataset.messageId;

    const row = keyed.find((each) => each.key === key)?.row;

    if (
      row?.kind !== 'assistant' ||
      row.state !== 'saved' ||
      (live && row === last)
    ) {
      return undefined;
    }

    return (text: string) => start(answerEnd(row), text);
  };

  const after = fresh?.after ?? sides.find((each) => each.id === side)?.after;

  const answer = after === undefined ? undefined : rowAt(keyed, after)?.key;

  const close = () => open(undefined);

  const content = () => {
    if (!onSide) {
      return undefined;
    }

    if (fresh) {
      return (
        <SidePane onClose={close} title={newTitle}>
          <SideStart
            key={fresh.after}
            after={fresh.after}
            answer={answer}
            id={id}
            model={model}
            onQuotesChange={(quotes) => setFresh({ ...fresh, quotes })}
            onStarted={onSide}
            quotes={fresh.quotes}
          />
        </SidePane>
      );
    }

    if (side === undefined) {
      return undefined;
    }

    return (
      <KeptSide
        key={side}
        answer={answer}
        chat={id}
        id={side}
        onClose={close}
        onOpen={open}
        onQuote={(text) => {
          if (!beside) {
            close();
          }

          onQuote(text);
        }}
        sides={sides}
      />
    );
  };

  const shown = content();

  const pane: Pane | undefined = shown && {
    content: <OpenSubagent value={undefined}>{shown}</OpenSubagent>,
    description: 'A chat beside this one',
    onClose: close,
    title: 'Side chat',
  };

  return {
    onSide: startable ? start : undefined,
    opener,
    pane,
    placed,
    sideOf: startable ? sideOf : undefined,
  };
}
