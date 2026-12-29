import {
  type Hop,
  type Live,
  type RunProps,
  useLive,
  Verb,
} from '@/components/chat/run';
import { asks, callsOf, cheerOf } from '@/components/chat/run-facts';
import type { useTranscript } from '@/components/chat/transcript-state';
import { LiveMark } from '@/components/ui/live-mark';
import {
  RunLine,
  RunLineNote,
  RunLineTime,
  RunLineVerb,
  RunTab,
} from '@/components/ui/run-line';
import { locate } from '@/lib/chat/locate';
import { type Step, worked } from '@/lib/chat/spans';
import { ToolHistory } from '@/lib/chat/tool-history';
import { useMoment } from '@/lib/feel/moment';
import { fade, spring } from '@/lib/feel/motion';
import { useInView } from '@/lib/in-view';
import { duration } from '@/lib/time';
import { AnimatePresence, m } from 'motion/react';
import { useState } from 'react';

function DockLive({ onJump, ...run }: Live & { onJump: () => void }) {
  const {
    asking,
    band,
    elapsed,
    label,
    mark,
    paused,
    pose,
    prompt,
    stall,
    target,
    tick,
  } = useLive(run);

  const timed = (band === 'summary' || band === 'leave') && !paused;

  if (asking) {
    return (
      <RunTab
        onClick={() => {
          if (!(target && locate(target))) {
            onJump();
          }
        }}
      >
        <RunLine fit mark={mark}>
          <RunLineVerb className='shrink-0 text-status-attention-ink'>
            Needs you
          </RunLineVerb>
          {prompt && <RunLineNote roomy>{prompt}</RunLineNote>}
        </RunLine>
      </RunTab>
    );
  }

  return (
    <RunTab onClick={onJump}>
      <span className='sr-only'>Show what Lab is doing: </span>
      <RunLine fit mark={mark} stall={stall}>
        <Verb
          label={label}
          live={pose === 'pondering' || pose === 'working'}
          tick={tick}
        />
        {timed && <RunLineTime roomy>{duration(elapsed)}</RunLineTime>}
      </RunLine>
    </RunTab>
  );
}

function Dock({
  hop,
  onJump,
  shown,
  span,
  steps,
  working,
  ...run
}: RunProps & { hop: Hop; onJump: () => void; shown: boolean }) {
  const calls = callsOf(steps);

  const total = worked(span, calls, run.results);

  return (
    <AnimatePresence>
      {shown && (
        <m.div
          key='dock'
          animate={{ opacity: 1, y: 0 }}
          className='absolute bottom-full left-8 flex w-max max-w-1/3 translate-y-px'
          exit={{ opacity: 0, transition: fade.leave, y: 8 }}
          initial={{ opacity: 0, y: 8 }}
          transition={{ ...fade.base, y: spring.snap }}
        >
          {working ? (
            <DockLive {...run} calls={calls} onJump={onJump} />
          ) : (
            <RunTab onClick={onJump}>
              <span className='sr-only'>Show the finished run: </span>
              <RunLine fit mark={<LiveMark className='size-3.5' state={hop} />}>
                <RunLineVerb>
                  {total === undefined
                    ? 'Worked'
                    : `Worked for ${duration(total)}`}
                </RunLineVerb>
              </RunLine>
            </RunTab>
          )}
        </m.div>
      )}
    </AnimatePresence>
  );
}

export function useRunDock(
  transcript: ReturnType<typeof useTranscript>,
  steps: readonly Step[]
) {
  const {
    activity,
    backoff,
    busy,
    clock,
    failure,
    history,
    progress,
    reply,
    results,
  } = transcript;

  const [head, setHead] = useState<HTMLElement | null>(null);

  const seen = useInView(head);

  const [card, setCard] = useState<HTMLElement | null>(null);

  const answerable = useInView(card) && card !== null;

  const hop = useMoment(
    failure === undefined ? cheerOf(steps, reply?.span, results) : undefined,
    { when: !busy }
  );

  const asking = busy && asks(steps, progress, results);

  return {
    card: setCard,
    dock: (
      <ToolHistory value={history}>
        <Dock
          activity={activity}
          clock={clock}
          hop={hop.mark}
          onJump={() => head?.scrollIntoView({ block: 'center' })}
          progress={progress}
          results={results}
          retry={backoff}
          shown={asking ? !answerable : (busy || hop.on) && !seen}
          span={reply?.span}
          steps={steps}
          working={busy}
          writing={
            reply?.state === 'streaming' && reply.parts.at(-1)?.type === 'text'
          }
        />
      </ToolHistory>
    ),
    head: setHead,
    hop: seen ? hop.mark : undefined,
  };
}
