import { inHomeScreenApp } from '@/lib/native';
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
  start: () => void;
  stop: () => void;
};

type RecognitionConstructor = new () => Recognition;

declare global {
  interface Window {
    SpeechRecognition?: RecognitionConstructor;
    webkitSpeechRecognition?: RecognitionConstructor;
  }
}

type DictationState =
  | { kind: 'failed'; message: string }
  | { kind: 'idle' }
  | { kind: 'listening' };

const idle: DictationState = { kind: 'idle' };

const quiet = new Set<string>(['aborted', 'no-speech']);

const failures: Record<string, string> = {
  'audio-capture': 'Couldn’t find a microphone. Connect one to dictate.',
  network: 'Couldn’t reach dictation. Check your connection and try again.',
  'not-allowed': 'Couldn’t use the microphone. Allow access to dictate.',
  'service-not-allowed':
    'Couldn’t use the microphone. Allow access to dictate.',
};

function recognizer() {
  return window.SpeechRecognition ?? window.webkitSpeechRecognition;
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

export function useDictation(onDraftChange: Dispatch<SetStateAction<string>>) {
  const [state, setState] = useState(idle);
  const recognition = useRef<Recognition>(undefined);

  useEffect(() => () => recognition.current?.abort(), []);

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
        setState({
          kind: 'failed',
          message:
            failures[event.error] ?? 'Couldn’t keep dictating. Try again.',
        });
      }
    });

    current.addEventListener('end', () => {
      if (live()) {
        recognition.current = undefined;
        setState((now) => (now.kind === 'listening' ? idle : now));
      }
    });

    recognition.current = current;
    setState({ kind: 'listening' });
    current.start();
  };

  const stop = () => recognition.current?.stop();

  const cancel = () => {
    const current = recognition.current;

    recognition.current = undefined;
    setState(idle);
    current?.abort();
  };

  return {
    cancel,
    start,
    state,
    stop,
    supported: recognizer() !== undefined && !inHomeScreenApp(),
  };
}
