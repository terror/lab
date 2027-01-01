import { descriptions } from '@lab/harness';
import type { ToolDetails } from '@lab/protocol/details';
import type { z } from 'zod';

import { type Action, type ActionName, byPerson } from '../actions/action';
import type { Bucket } from '../core/rate';
import { checkRate } from '../http/limits';
import { tool } from './tool';

export function actionTool<
  Name extends ActionName,
  Input extends z.ZodObject,
  Details extends ToolDetails<Name>,
>(
  { effect, input, name, run, say }: Action<Name, Input, Details>,
  {
    about = descriptions[name],
    asks = effect === 'remove' ? 'Ask the user first.' : undefined,
    limit,
  }: { about?: string; asks?: string | false; limit?: Bucket } = {}
) {
  return tool({
    description: asks ? `${about} ${asks}` : about,
    effect,
    input,
    name,
    run: async ({ agent, user }, given) => {
      if (limit) {
        checkRate(limit, user.id);
      }

      const by = { ...byPerson(user.id), agent };

      return say(await run(by, given), by);
    },
  });
}
