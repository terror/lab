import {
  type DictationState,
  failures,
  idle,
} from '@/components/composer/dictation-state';
import { useRecording } from '@/components/composer/recording';
import { useAwake } from '@/lib/feel/awake';
import { notifyError } from '@/lib/feel/notify';
import { inHomeScreenApp } from '@/lib/home-screen';
import {
  type Dispatch,
  type SetStateAction,
  useEffect,
  useRef,
  useState,
} from 'react';

type Recognition = {
  abort: () => void;
  addEventListener: {
    (type: 'end', listener: () => void): void;
    (
      type: 'error',
      listener: (event: SpeechRecognitionErrorEvent) => void
    ): void;
    (type: 'result', listener: (event: SpeechRecognitionEvent) => void): void;
  };
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  processLocally?: boolean;
  start: () => void;
  stop: () => void;
};

type RecognitionOptions = {
  langs: string[];
  processLocally: boolean;
  quality: 'dictation';
};

type RecognitionConstructor = {
  available?: (options: RecognitionOptions) => Promise<string>;
  install?: (options: RecognitionOptions) => Promise<boolean>;
  new (): Recognition;
};

declare global {
  interface Window {
    SpeechRecognition?: RecognitionConstructor;
    webkitSpeechRecognition?: RecognitionConstructor;
  }
}

const quiet = new Set<string>(['aborted', 'no-speech']);

function recognizer() {
  return window.SpeechRecognition ?? window.webkitSpeechRecognition;
}

async function onDevice(Recognizer: RecognitionConstructor) {
  const options: RecognitionOptions = {
    langs: [navigator.language],
    processLocally: true,
    quality: 'dictation',
  };

  try {
    if ((await Recognizer.available?.(options)) === 'available') {
      return true;
    }

    Recognizer.install?.(options).catch(() => undefined);
  } catch {
    return false;
  }

  return false;
}

function transcript(results: SpeechRecognitionResultList) {
  return Array.from(results, (result) => result[0]?.transcript ?? '')
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function dictated(draft: string, spoken: string, text: string) {
  if (spoken && draft.endsWith(spoken)) {
    return `${draft.slice(0, -spoken.length)}${text}`;
  }

  const index = spoken ? draft.lastIndexOf(`${spoken}\n\n`) : -1;

  if (index >= 0) {
    return `${draft.slice(0, index)}${text}${draft.slice(index + spoken.length)}`;
  }

  return [draft.trimEnd(), text].filter(Boolean).join(' ');
}

function useRecognition(onDraftChange: Dispatch<SetStateAction<string>>) {
  const [state, setState] = useState<DictationState>(idle);
  const recognition = useRef<Recognition>(undefined);

  useEffect(
    () => () => {
      const current = recognition.current;

      recognition.current = undefined;
      current?.abort();
    },
    []
  );

  const start = () => {
    const Recognizer = recognizer();

    if (!Recognizer) {
      return;
    }

    const current = new Recognizer();

    let spoken = '';

    current.continuous = true;
    current.interimResults = true;
    current.lang = navigator.language;

    const live = () => recognition.current === current;

    current.addEventListener('result', (event) => {
      const text = transcript(event.results);

      if (live() && text) {
        const before = spoken;

        spoken = text;
        onDraftChange((draft) => dictated(draft, before, text));
      }
    });

    current.addEventListener('error', (event) => {
      if (live() && !quiet.has(event.error)) {
        setState(idle);
        notifyError(
          failures[event.error] ?? 'Couldn’t keep dictating. Try again.'
        );
      }
    });

    current.addEventListener('end', () => {
      if (live()) {
        recognition.current = undefined;
        setState(idle);
      }
    });

    const listen = () => {
      current.start();
      setState({ kind: 'listening', stop: () => current.stop() });
    };

    recognition.current = current;

    if (!Recognizer.available) {
      listen();

      return;
    }

    setState({ kind: 'opening' });

    const begin = async () => {
      const local = await onDevice(Recognizer);

      if (live()) {
        current.processLocally = local;
        listen();
      }
    };

    void begin();
  };

  const cancel = () => {
    const current = recognition.current;

    recognition.current = undefined;
    setState(idle);
    current?.abort();
  };

  const stop = () => {
    if (state.kind === 'opening') {
      cancel();
    }

    if (state.kind === 'listening') {
      state.stop();
    }
  };

  return {
    cancel,
    holding: false,
    onType: cancel,
    start,
    state,
    stop,
    supported: recognizer() !== undefined,
  };
}

export function useDictation(onDraftChange: Dispatch<SetStateAction<string>>) {
  const recognition = useRecognition(onDraftChange);
  const recording = useRecording(onDraftChange);

  const dictation =
    inHomeScreenApp() || recording.own ? recording : recognition;

  const { kind } = dictation.state;

  const listening = kind === 'opening' || kind === 'listening';

  useAwake(listening);

  return { ...dictation, listening };
}
