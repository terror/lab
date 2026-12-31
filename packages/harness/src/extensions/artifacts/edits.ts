import { arr, obj, str } from '@earendil-works/pi-schema';

import { closestText } from '../closest';

export const ARTIFACT_LENGTH = 300_000;

export type Edit = { all?: boolean; new: string; old: string };

export function applyEdits(
  content: string,
  edits: readonly Edit[],
  limit = Number.POSITIVE_INFINITY
) {
  return edits.reduce<{ content: string } | { error: string }>(
    (current, edit, index) => {
      if ('error' in current) {
        return current;
      }

      const parts = current.content.split(edit.old);

      const matches = parts.length - 1;

      if (edit.all ? matches === 0 : matches !== 1) {
        const closest =
          matches === 0 ? closestText(current.content, edit.old) : undefined;

        return {
          error: [
            `Edit ${index + 1} must match ${edit.all ? 'at least' : 'exactly'} once, but its old text matches ${matches} times.`,
            ...(closest === undefined
              ? []
              : [`The closest text is:\n\n${closest}`]),
          ].join(' '),
        };
      }

      const growth = matches * (edit.new.length - edit.old.length);

      if (current.content.length + growth > limit) {
        return {
          error: `Edit ${index + 1} makes the text longer than ${limit} characters.`,
        };
      }

      return { content: parts.join(edit.new) };
    },
    { content }
  );
}

export const artifactEdits = arr(
  obj({
    new: str({
      description: 'The replacement text.',
      maxLength: ARTIFACT_LENGTH,
    }),
    old: str({
      description: 'Text that appears exactly once in the current version.',
      maxLength: ARTIFACT_LENGTH,
      minLength: 1,
    }),
  }),
  { maxItems: 50, minItems: 1 }
);
