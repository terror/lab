import { assertNever } from './assert';

export const LOCAL = 'local';

export type LocalTrial =
  | { kind: 'failed'; message: string }
  | { kind: 'ready'; seconds: number }
  | { kind: 'slow' }
  | { kind: 'small_context' }
  | { kind: 'toolless' };

export function leavesServer(from: string | undefined, to: string) {
  return from === LOCAL && to !== LOCAL;
}

function wait(seconds: number) {
  const [count, unit] =
    seconds < 90 ? [seconds, 'second'] : [Math.round(seconds / 60), 'minute'];

  return `${count} ${unit}${count === 1 ? '' : 's'}`;
}

export function trialVerdict(trial: LocalTrial) {
  switch (trial.kind) {
    case 'failed':
      return trial.message;
    case 'ready':
      return `Works with Lab. The first answer in a chat takes about ${wait(trial.seconds)}, and later ones are quicker.`;
    case 'slow':
      return 'Too slow for Lab here. It didn’t finish within 5 minutes.';
    case 'small_context':
      return 'Its context length is set below 32,000 tokens, which is too little for Lab.';
    case 'toolless':
      return 'It answers but didn’t use a tool when asked, so most of Lab won’t work with it.';
    default:
      return assertNever(trial);
  }
}
