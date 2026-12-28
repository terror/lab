import type { Context } from '@earendil-works/chord/context';
import type { ToolExecutionApi } from '@earendil-works/pi-durable';
import { oneOf, opt, str } from '@lab/harness';

import { report } from '../core/report';
import { type Place, type Where, places } from './chat-computer';

export type Chosen = { computer?: Place };

export function at(
  { conversationId }: Pick<ToolExecutionApi, 'conversationId'>,
  { computer }: Chosen
) {
  return { conversationId, place: computer };
}

export function changingAt(
  api: ToolExecutionApi,
  context: Context,
  chosen: Chosen
): Where {
  return {
    ...at(api, chosen),
    change: {
      onAsking: (asking) => {
        void api.details({ asking }, context).catch(report);
      },
      signal: context.abortSignal,
    },
  };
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
