import {
  type CodeHighlighterPlugin,
  type HighlightResult,
  code,
} from '@streamdown/code';

import type { Answer, Question } from './code-worker';

const KEPT = 200;

export function createCodePlugin(): CodeHighlighterPlugin {
  const kept = new Map<string, HighlightResult>();
  const waiting = new Map<number, (result: HighlightResult) => void>();

  const worker = new Worker(new URL('./code-worker.ts', import.meta.url), {
    type: 'module',
  });

  worker.addEventListener(
    'message',
    ({ data: { id, result } }: MessageEvent<Answer>) => {
      waiting.get(id)?.(result);
      waiting.delete(id);
    }
  );

  let asked = 0;

  return {
    ...code,
    highlight: (options, callback) => {
      if (options.isIncomplete) {
        return code.highlight(options, callback);
      }

      const key = `${options.language}\n${options.code}`;

      const result = kept.get(key);

      if (result) {
        return result;
      }

      asked += 1;

      waiting.set(asked, (answer) => {
        kept.set(key, answer);

        for (const old of [...kept.keys()].slice(0, -KEPT)) {
          kept.delete(old);
        }

        callback?.(answer);
      });

      worker.postMessage({ id: asked, options } satisfies Question, {});

      return null;
    },
  };
}
