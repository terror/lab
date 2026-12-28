import type { ToolExecutionApi } from '@earendil-works/pi-durable';
import { oneOf, opt, str } from '@lab/harness';

import { type Place, places } from './chat-computer';

export type Chosen = { computer?: Place };

export function at(
  { conversationId }: Pick<ToolExecutionApi, 'conversationId'>,
  { computer }: Chosen
) {
  return { conversationId, place: computer };
}

export const path = str({
  description:
    'A path on the computer, relative to the working directory unless it starts with /.',
  maxLength: 1_000,
  minLength: 1,
});

export const computer = opt(
  oneOf(places, {
    description:
      "Which computer to use: cloud, or mac for the user's own Mac. Only needed when they have both.",
  })
);
