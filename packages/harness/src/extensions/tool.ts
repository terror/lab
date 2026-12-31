import { type ToolRegistration, defineTool } from '@earendil-works/pi-durable';
import type { ShownArg, StoredDetails } from '@lab/protocol/details';

import { descriptions } from '../prompts';

type ToolArgs<TParameters extends object> = Parameters<
  ToolRegistration<TParameters>['execute']
>[0];

export function trimmed<Args>(args: Args, keys: readonly (keyof Args)[]): Args {
  if (typeof args !== 'object' || args === null) {
    return args;
  }

  const texts = keys.flatMap((key) => {
    const value = args[key];

    return typeof value === 'string' ? [[key, value.trim()] as const] : [];
  });

  return { ...args, ...Object.fromEntries(texts) };
}

type Described = keyof typeof descriptions;

type Shows<Name extends Described, TParameters extends object> = [
  ShownArg<Name>,
] extends [keyof ToolArgs<TParameters>]
  ? unknown
  : { missing: Exclude<ShownArg<Name>, keyof ToolArgs<TParameters>> };

type Definition<Name extends Described, TParameters extends object> = Pick<
  ToolRegistration<TParameters, StoredDetails<Name>>,
  Exclude<keyof ToolRegistration, 'description'>
> &
  Shows<Name, TParameters> & {
    name: Name;
    trims?: readonly (keyof ToolArgs<TParameters>)[];
  };

export function labTool<Name extends Described, TParameters extends object>({
  trims,
  ...definition
}: Definition<Name, TParameters> & {
  callers: NonNullable<ToolRegistration<TParameters>['callers']>;
}) {
  return defineTool<TParameters, StoredDetails<Name>>({
    ...definition,
    description: descriptions[definition.name],
    ...(trims && {
      prepareArguments: (args: ToolArgs<TParameters>) => trimmed(args, trims),
    }),
  });
}

export function actionTool<Name extends Described>({
  note,
  ...definition
}: Omit<
  ToolRegistration<object, StoredDetails<Name>>,
  'description' | 'replay'
> & { name: Name; note?: string }) {
  return defineTool<object, StoredDetails<Name>>({
    ...definition,
    description: [descriptions[definition.name], note]
      .filter(Boolean)
      .join(' '),
    replay: 'safe',
  });
}

export function readTool<Name extends Described, TParameters extends object>(
  definition: Definition<Name, TParameters>
) {
  return labTool({
    ...definition,
    callers: ['model', 'tools'],
    replay: 'safe',
  });
}

export function waitingTool<Name extends Described, TParameters extends object>(
  definition: Definition<Name, TParameters>
) {
  return labTool({ ...definition, callers: ['model'], replay: 'safe' });
}
