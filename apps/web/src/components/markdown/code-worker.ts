import {
  type HighlightOptions,
  type HighlightResult,
  code,
} from '@streamdown/code';

export type Question = { id: number; options: HighlightOptions };

export type Answer = { id: number; result: HighlightResult };

self.addEventListener(
  'message',
  ({ data: { id, options } }: MessageEvent<Question>) => {
    const answer = (result: HighlightResult) =>
      self.postMessage(
        {
          id,
          result: { ...result, grammarState: undefined },
        } satisfies Answer,
        {}
      );

    const result = code.highlight(options, answer);

    if (result) {
      answer(result);
    }
  }
);
