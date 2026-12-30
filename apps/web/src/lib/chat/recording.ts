import { call, client } from '@/lib/data/client';
import { notifyError, notifyWhile, retryToast } from '@/lib/feel/notify';
import { inHomeScreenApp } from '@/lib/native';
import { queryOptions, useQuery } from '@tanstack/react-query';
import {
  type Dispatch,
  type SetStateAction,
  useEffect,
  useRef,
  useState,
} from 'react';

import {
  type Delivery,
  type DictationState,
  failures,
  idle,
  pendingDelivery,
} from './dictation-state';

const LIMIT_MS = 5 * 60_000;

const BITS_PER_SECOND = 32_000;

const reasons: Record<string, string | undefined> = {
  NotAllowedError: failures['not-allowed'],
  NotFoundError: failures['audio-capture'],
};

const dictationQueryOptions = queryOptions({
  queryKey: ['dictation'],
  queryFn: ({ signal }) =>
    call(client.dictation.$get(undefined, { init: { signal } })),
  staleTime: Infinity,
});

function reason(error: unknown) {
  if (error instanceof DOMException) {
    return reasons[error.name] ?? 'Couldn’t keep dictating. Try again.';
  }

  return error instanceof Error ? error.message : String(error);
}

async function record(signal: AbortSignal, stopped: AbortSignal) {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: true });

  try {
    const recorder = new MediaRecorder(stream, {
      audioBitsPerSecond: BITS_PER_SECOND,
    });

    const chunks: Blob[] = [];

    recorder.addEventListener('dataavailable', ({ data }) => chunks.push(data));

    const ended = new Promise((resolve) => {
      recorder.addEventListener('stop', resolve);
    });

    recorder.start();

    const finished = AbortSignal.any([
      signal,
      stopped,
      AbortSignal.timeout(LIMIT_MS),
    ]);

    if (!finished.aborted) {
      await new Promise((resolve) => {
        finished.addEventListener('abort', resolve);
      });
    }

    recorder.stop();

    await ended;

    return new File(chunks, 'dictation', { type: recorder.mimeType });
  } finally {
    for (const track of stream.getTracks()) {
      track.stop();
    }
  }
}

async function transcribe(audio: File, signal?: AbortSignal) {
  const [type = ''] = audio.type.split(';');

  const { text } = await call(
    client.dictation.$post({ form: { audio, type } }, { init: { signal } })
  );

  signal?.throwIfAborted();

  return text;
}

export function useRecording(onDraftChange: Dispatch<SetStateAction<string>>) {
  const [state, setState] = useState<DictationState>(idle);
  const canceling = useRef<AbortController>(undefined);
  const stopping = useRef<AbortController>(undefined);

  const { data } = useQuery({
    ...dictationQueryOptions,
    enabled: inHomeScreenApp(),
  });

  useEffect(() => () => canceling.current?.abort(), []);

  const add = (text: string) => {
    if (text) {
      onDraftChange((draft) =>
        [draft.trimEnd(), text].filter(Boolean).join(' ')
      );
    }
  };

  const offerRetry = (audio: File, error: unknown) =>
    retryToast(reason(error), async () => {
      try {
        add(
          await notifyWhile('Writing down what you said…', transcribe(audio))
        );
      } catch (failure) {
        offerRetry(audio, failure);
      }
    });

  const run = async (signal: AbortSignal, stopped: AbortSignal) => {
    const audio = await record(signal, stopped);

    signal.throwIfAborted();
    setState((last) => ({ kind: 'writing', delivery: pendingDelivery(last) }));

    try {
      add(await transcribe(audio, signal));
      setState((last) => {
        const delivery = pendingDelivery(last);

        return delivery ? { kind: 'written', delivery } : idle;
      });
    } catch (error) {
      signal.throwIfAborted();
      setState(idle);
      offerRetry(audio, error);
    }
  };

  const start = () => {
    const cancel = new AbortController();
    const stop = new AbortController();

    canceling.current = cancel;
    stopping.current = stop;

    setState({ kind: 'listening' });

    run(cancel.signal, stop.signal).catch((error: Error) => {
      if (!cancel.signal.aborted) {
        setState(idle);
        notifyError(reason(error));
      }
    });
  };

  const cancel = () => {
    canceling.current?.abort();
    setState(idle);
  };

  const stop = (delivery?: Delivery) => {
    if (delivery) {
      setState((last) => (last.kind === 'idle' ? last : { ...last, delivery }));
    }

    stopping.current?.abort();
  };

  return {
    cancel,
    holding: state.kind === 'listening' || state.kind === 'writing',
    onType: () => undefined,
    start,
    state,
    stop,
    supported: data?.available === true,
  };
}
