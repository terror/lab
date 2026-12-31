export type Delivery = 'background' | 'submit';

export type DictationState =
  | { kind: 'idle' }
  | { kind: 'opening' }
  | { kind: 'listening'; delivery?: Delivery; stop: () => void }
  | { kind: 'writing'; delivery?: Delivery }
  | { kind: 'written'; delivery: Delivery };

export const idle: DictationState = { kind: 'idle' };

export function pendingDelivery(state: DictationState) {
  return state.kind === 'idle' || state.kind === 'opening'
    ? undefined
    : state.delivery;
}

export const failures: Record<string, string> = {
  'audio-capture': 'Couldn’t find a microphone. Connect one to dictate.',
  network: 'Couldn’t reach dictation. Check your connection and try again.',
  'not-allowed': 'Couldn’t use the microphone. Allow access to dictate.',
  'service-not-allowed':
    'Couldn’t use the microphone. Allow access to dictate.',
};
