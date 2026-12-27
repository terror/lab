export type DictationState =
  | { kind: 'failed'; message: string }
  | { kind: 'idle' }
  | { kind: 'listening' }
  | { kind: 'writing' };

export const idle: DictationState = { kind: 'idle' };

export const failures: Record<string, string> = {
  'audio-capture': 'Couldn’t find a microphone. Connect one to dictate.',
  network: 'Couldn’t reach dictation. Check your connection and try again.',
  'not-allowed': 'Couldn’t use the microphone. Allow access to dictate.',
  'service-not-allowed':
    'Couldn’t use the microphone. Allow access to dictate.',
};
