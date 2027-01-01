import { dictated } from '@lab/protocol/dictation';
import { useQuery } from '@tanstack/react-query';
import { type NativeModule, requireNativeModule } from 'expo';
import { randomUUID } from 'expo-crypto';
import { useEffect, useRef, useState } from 'react';
import { Alert } from 'react-native';

import { type DraftKey, readDraft, writeDraft } from './drafts';

type Problem = 'denied' | 'failed' | 'unreachable';

type Events = {
  end: (event: { id: string; problem?: Problem }) => void;
  open: (event: { id: string }) => void;
  text: (event: { id: string; text: string }) => void;
};

declare class Dictation extends NativeModule<Events> {
  cancel: () => void;
  finish: () => void;
  listen: (id: string) => void;
  supported: () => Promise<boolean>;
}

const native = requireNativeModule<Dictation>('Dictation');

const problems: Record<Problem, string> = {
  denied: 'Couldn’t use the microphone. Allow access to it in Settings.',
  failed: 'Couldn’t keep dictating. Try again.',
  unreachable: 'Couldn’t reach dictation. Check your connection and try again.',
};

export function useDictation(key: DraftKey) {
  const [state, setState] = useState<'idle' | 'listening' | 'opening'>('idle');
  const leave = useRef<() => void>(undefined);

  const { data: supported = false } = useQuery({
    queryKey: ['dictation'],
    queryFn: () => native.supported(),
    staleTime: Infinity,
  });

  const cancel = () => {
    if (leave.current) {
      leave.current();
      native.cancel();
    }
  };

  useEffect(
    () => () => {
      if (leave.current) {
        leave.current();
        native.cancel();
      }
    },
    []
  );

  const start = () => {
    const session = randomUUID();

    let spoken = '';

    const listeners = [
      native.addListener('open', ({ id }) => {
        if (id === session) {
          setState('listening');
        }
      }),
      native.addListener('text', ({ id, text }) => {
        if (id === session) {
          const { content } = readDraft(key);

          writeDraft(key, { content: dictated(content, spoken, text) });
          spoken = text;
        }
      }),
      native.addListener('end', ({ id, problem }) => {
        if (id === session) {
          leave.current?.();

          if (problem) {
            Alert.alert(problems[problem]);
          }
        }
      }),
    ];

    leave.current = () => {
      leave.current = undefined;
      setState('idle');

      for (const listener of listeners) {
        listener.remove();
      }
    };

    setState('opening');
    native.listen(session);
  };

  return { cancel, start, state, stop: () => native.finish(), supported };
}
