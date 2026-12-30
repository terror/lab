import { useMoment } from '@/lib/feel/moment';
import { useEffect, useState } from 'react';

import {
  type Question,
  type Topic,
  answerTo,
  isQuestion,
  questions,
} from './questions';

const START_MS = 600;

const WORD_MS = 36;

export type Asked = {
  from: DOMRect | undefined;
  key: string;
  topic: Topic;
  typed: boolean;
  words: string;
};

export function useTranscript() {
  const writes = useMoment('landing.answer').on;
  const [asked, setAsked] = useState<Asked[]>([]);
  const [shown, setShown] = useState<number>();

  const left = (Object.keys(questions) as Question[]).filter(
    (question) => !asked.some(({ topic }) => topic === question)
  );

  const latest = asked.at(-1);
  const written = writes ? shown : undefined;
  const answer = latest && answerTo(latest.topic, left.length);
  const total = answer ? `${answer.lead} ${answer.body}`.split(' ').length : 0;

  useEffect(() => {
    if (written === undefined) {
      return undefined;
    }

    const timer = window.setTimeout(
      () => setShown(written < total ? written + 1 : undefined),
      written === 0 ? START_MS : WORD_MS
    );

    return () => window.clearTimeout(timer);
  }, [total, written]);

  function ask({ from, topic, typed, words }: Omit<Asked, 'key'>) {
    const seen = asked.some((one) => one.topic === topic);

    if (seen && !typed) {
      return;
    }

    const repeated = seen || !isQuestion(topic);
    const key = repeated ? `${topic}-${asked.length + 1}` : topic;

    setAsked([...asked, { from, key, topic, typed, words }]);
    setShown(0);
  }

  return { ask, asked, latest, left, written };
}

export type Transcript = ReturnType<typeof useTranscript>;
