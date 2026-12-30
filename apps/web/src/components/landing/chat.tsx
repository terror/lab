import { type ReactNode, useLayoutEffect, useRef } from 'react';

import { Composer } from './composer';
import { type Entry, GoogleButton } from './google-button';
import { MonsterDemo } from './monster-demo';
import { PourDemo } from './pour-demo';
import { type Question, answerTo, questions, topicOf } from './questions';
import { Suggestions } from './suggestions';
import { TalkDemo } from './talk-demo';
import { Turn } from './turn';
import type { Asked, Transcript } from './use-transcript';
import { WatchDemo } from './watch-demo';

export function Chat({
  busy,
  onAsk,
  onEaten,
  onPoint,
  onSignIn,
  transcript: { asked, latest, left, written },
}: Entry & {
  onAsk: (question: Omit<Asked, 'key'>) => void;
  onEaten: (eaten: number) => void;
  onPoint: (question: Element | undefined) => void;
  transcript: Transcript;
}) {
  const input = useRef<HTMLInputElement>(null);

  useLayoutEffect(() => {
    if (latest?.typed) {
      input.current?.focus({ preventScroll: true });
    }
  }, [latest]);

  const arrived = written === undefined ? latest?.key : undefined;

  const demos: Record<Question, ReactNode> = {
    away: <WatchDemo arrived={arrived === 'away'} />,
    door: latest && !left.includes('door') && (
      <GoogleButton busy={busy} onSignIn={onSignIn} />
    ),
    made: <MonsterDemo onEaten={onEaten} />,
    what: <PourDemo />,
    who: <TalkDemo />,
  };

  return (
    <section
      aria-label='An example chat with Lab'
      className='mx-auto flex max-w-3xl flex-col px-6'
    >
      {[
        ...asked.map((one) => (
          <Turn
            key={one.key}
            answer={answerTo(one.topic, left.length)}
            arrived={arrived === one.key}
            asked={one}
            latest={one === latest}
            question={one.words}
            written={one === latest ? written : undefined}
          >
            {demos[one.key as Question]}
          </Turn>
        )),
        <Composer
          key='composer'
          input={input}
          onSend={(words, from) =>
            onAsk({ from, topic: topicOf(words), typed: true, words })
          }
        />,
        <Suggestions
          key='suggestions'
          left={left}
          onPick={(topic, from) =>
            onAsk({ from, topic, typed: false, words: questions[topic] })
          }
          onPoint={onPoint}
        />,
        ...left.map((topic) => (
          <Turn
            key={topic}
            answer={answerTo(topic, left.length)}
            question={questions[topic]}
          >
            {demos[topic]}
          </Turn>
        )),
      ]}
      <p aria-live='polite' className='sr-only'>
        {written === undefined ? latest && 'Lab answered' : 'Lab is answering'}
      </p>
    </section>
  );
}
