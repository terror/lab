import type { Context } from '@earendil-works/chord/context';
import type { ToolExecutionApi } from '@earendil-works/pi-durable';
import { begin, caught } from '@lab/harness';

type Changed = {
  asking?: boolean;
  durationMs?: number;
  exitCode?: number;
  path?: string;
};

export function changing<T extends Changed>(
  api: ToolExecutionApi,
  context: Context,
  run: () => ReturnType<typeof caught<T>>
) {
  return caught<T>(async () => {
    await begin(api, context);

    return run();
  });
}
