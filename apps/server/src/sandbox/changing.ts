import type { Context } from '@earendil-works/chord/context';
import type { JsonObject, ToolExecutionApi } from '@earendil-works/pi-durable';
import { begin, caught } from '@lab/harness';
import type { Approval, ComputerPlace } from '@lab/protocol/details';

import { report } from '../core/report';
import type { Where } from './chat-computer';
import { placeOf } from './place';

type Changed = {
  asking?: boolean;
  durationMs?: number;
  exitCode?: number;
  path?: string;
};

type Run<T extends JsonObject> = (where: Where) => ReturnType<typeof caught<T>>;

export function looking<T extends JsonObject>(
  { conversationId }: Pick<ToolExecutionApi, 'conversationId'>,
  { abortSignal: signal }: Context,
  run: Run<T>,
  started?: ComputerPlace
) {
  return caught(async () => {
    const place = started ?? (await placeOf(conversationId)).place;

    const result = await caught(() =>
      run({ change: { signal }, conversationId, place })
    );

    return {
      ...result,
      details: result.details && { ...result.details, computer: place },
    };
  });
}

export function changing<T extends Changed>(
  api: ToolExecutionApi,
  context: Context,
  run: Run<T>,
  {
    approval,
    resuming = false,
  }: { approval?: Approval; resuming?: boolean } = {}
) {
  return looking<T>(
    api,
    context,
    async (where) => {
      if (!resuming) {
        await begin(api, context);
      }

      const shown = { computer: where.place, ...(approval && { approval }) };

      await api.details(shown, context);

      return run({
        ...where,
        change: {
          ...where.change,
          onAsking: (asking) => {
            void api.details({ ...shown, asking }, context).catch(report);
          },
        },
      });
    },
    resuming ? 'cloud' : undefined
  );
}
