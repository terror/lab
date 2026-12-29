import { str } from '@lab/harness';

export const path = str({
  description:
    'A path on the computer, relative to the working directory unless it starts with /.',
  maxLength: 1_000,
  minLength: 1,
});
