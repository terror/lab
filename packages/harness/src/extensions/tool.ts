import { type ToolRegistration, defineTool } from '@earendil-works/pi-durable';

import type { StoredDetails, ToolName } from '../details';

type ToolArgs<TParameters extends object> = Parameters<
  ToolRegistration<TParameters>['execute']
>[0];

export function trimmed<Args>(args: Args, keys: readonly (keyof Args)[]): Args {
  if (typeof args !== 'object' || args === null) {
    return args;
  }

  const texts = keys.flatMap((key) => {
    const value = args[key];

    return typeof value === 'string' ? [[key, value.trim()]] : [];
  });

  return Object.assign({}, args, Object.fromEntries(texts));
}

export function labTool<Name extends ToolName, TParameters extends object>({
  trims,
  ...definition
}: ToolRegistration<TParameters, StoredDetails<Name>> & {
  name: Name;
  trims?: readonly (keyof ToolArgs<TParameters>)[];
}) {
  return defineTool<TParameters, StoredDetails<Name>>({
    ...definition,
    ...(trims && {
      prepareArguments: (args: ToolArgs<TParameters>) => trimmed(args, trims),
    }),
  });
}
