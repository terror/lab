import {
  type Delivery,
  type DictationState,
  failures,
  idle,
  pendingDelivery,
} from '@/components/composer/dictation-state';
import { call, client } from '@/lib/data/client';
import { dictationQueryOptions } from '@/lib/data/dictation';
import { notifyError, notifyWhile, retryToast } from '@/lib/feel/notify';
import { useQuery } from '@tanstack/react-query';
import {
  type Dispatch,
  type SetStateAction,
  useEffect,
  useRef,
  useState,
} from 'react';

const LIMIT_MS = 5 * 60_000;

const BITS_PER_SECOND = 32_000;

const reasons: Record<string, string | undefined> = {
  NotAllowedError: failures['not-allowed'],
  NotFoundError: failures['audio-capture'],
};

function reason(error: unknown) {
  if (error instanceof DOMException) {
    return reasons[error.name] ?? 'Couldn’t keep dictating. Try again.';
  }

  return error instanceof Error ? error.message : String(error);
}

async function record(
  signal: AbortSignal,
  stopped: AbortSignal,
  onOpen: () => void
) {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: true });

  try {
    signal.throwIfAborted();
    onOpen();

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

  const { data } = useQuery(dictationQueryOptions);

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

  const run = async (signal: AbortSignal) => {
    const stopping = new AbortController();

    const audio = await record(signal, stopping.signal, () =>
      setState({ kind: 'listening', stop: () => stopping.abort() })
    );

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

    canceling.current = cancel;

    setState({ kind: 'opening' });

    run(cancel.signal).catch((error: Error) => {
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
    if (state.kind === 'opening') {
      canceling.current?.abort();
      setState(delivery ? { kind: 'written', delivery } : idle);
      return;
    }

    if (delivery) {
      setState((last) =>
        last.kind === 'idle' || last.kind === 'opening'
          ? last
          : { ...last, delivery }
      );
    }

    if (state.kind === 'listening') {
      state.stop();
    }
  };

  return {
    cancel,
    holding: state.kind !== 'idle' && state.kind !== 'written',
    onType: () => undefined,
    own: data?.own === true,
    start,
    state,
    stop,
    supported: data?.available === true && window.isSecureContext,
  };
}
