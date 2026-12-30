import type { Context } from '@earendil-works/chord/context';
import type { ImageContent } from '@earendil-works/pi-ai';
import {
  type ToolExecutionApi,
  type ToolExecutionResult,
  type ToolPark,
  defineExtension,
  defineTool,
  section,
} from '@earendil-works/pi-durable';
import { createToolSearchTool } from '@earendil-works/pi-durable/tool-search';
import type { SavedToolChoice, ToolChoice } from '@lab/protocol/connectors';
import type { SavedFile } from '@lab/protocol/details';

import { templates } from '../prompts';
import { pauseForApproval, whenApproved } from './host-input';
import { begin, caught, once, text } from './results';

export type ConnectorTool = {
  description: string;
  name: string;
  parameters: object;
  readOnly: boolean;
  title: string;
};

export type ConnectorResult = {
  images?: SavedFile[];
  isError: boolean;
  text: string;
};

export type Connector = {
  call: (
    tool: string,
    args: Record<string, unknown>,
    api: ToolExecutionApi,
    context: Context
  ) => Promise<ConnectorResult>;
  choices: Readonly<Record<string, SavedToolChoice>>;
  id: number;
  look: (
    images: readonly SavedFile[],
    api: ToolExecutionApi,
    context: Context
  ) => Promise<ImageContent[]>;
  name: string;
  slug: string;
  tools: readonly ConnectorTool[];
  trustReadOnly: boolean;
};

const TOOL_NAME_LENGTH = 64;

export function toolChoice(
  { choices, trustReadOnly }: Pick<Connector, 'choices' | 'trustReadOnly'>,
  { name, readOnly }: Pick<ConnectorTool, 'name' | 'readOnly'>
): ToolChoice {
  const saved = Object.hasOwn(choices, name) ? choices[name] : undefined;

  if (saved === undefined) {
    return trustReadOnly && readOnly ? 'allow' : 'ask';
  }

  if (saved === 'allowReads') {
    return readOnly ? 'allow' : 'ask';
  }

  return saved;
}

export function connectorToolName(slug: string, tool: string) {
  return `mcp__${slug}__${tool.replace(/[^\w-]/g, '_')}`.slice(
    0,
    TOOL_NAME_LENGTH
  );
}

function summary(args: Record<string, unknown>) {
  return Object.entries(args).map(
    ([key, value]) => `${key}: ${JSON.stringify(value)}`
  );
}

function namedTools(slug: string, tools: readonly ConnectorTool[]) {
  const taken = new Set<string>();

  const copies = new Map<string, number>();

  const free = (base: string): string => {
    if (!taken.has(base)) {
      return base;
    }

    const stem = base.slice(0, 60);

    const copy = (copies.get(stem) ?? 1) + 1;

    copies.set(stem, copy);

    const name = `${stem}_${copy}`;

    return taken.has(name) ? free(base) : name;
  };

  return tools.map((tool): [string, ConnectorTool] => {
    const name = free(connectorToolName(slug, tool.name));

    taken.add(name);

    return [name, tool];
  });
}

function connectorParts(connector: Connector) {
  const { call, id, look, name, slug, tools } = connector;

  const prefix = connectorToolName(slug, '');

  const namespace = {
    name: `mcp__${slug}`,
    description: `Read-only tools of the ${name} connector.`,
  };

  const usable = namedTools(slug, tools).flatMap(([toolName, tool]) => {
    const choice = toolChoice(connector, tool);

    if (choice === 'off') {
      return [];
    }

    const allowed = choice === 'allow';

    return [{ allowed, repeatable: allowed && tool.readOnly, tool, toolName }];
  });

  return {
    sections: [
      section(`connector-${slug}`, () =>
        templates.connector({
          count: usable.length,
          name,
          prefix,
          scripts: usable.some(({ repeatable }) => repeatable)
            ? namespace.name
            : null,
        })
      ),
    ],
    tools: usable.map(({ allowed, repeatable, tool, toolName }) =>
      defineTool({
        callers: repeatable ? undefined : ['model'],
        deferred: true,
        description: tool.description,
        name: toolName,
        namespace: repeatable ? namespace : undefined,
        parameters: tool.parameters,
        replay: 'safe',
        execute: async (
          args,
          api,
          context
        ): Promise<ToolExecutionResult | ToolPark> => {
          const input = args as Record<string, unknown>;

          const run = () =>
            caught(async () => {
              const { images = [], ...result } = await once<ConnectorResult>(
                api,
                'result',
                context,
                async () => {
                  if (!repeatable) {
                    await begin(api, context);
                  }

                  return call(tool.name, input, api, context);
                }
              );

              return {
                ...(images.length > 0 && { details: { images } }),
                isError: result.isError,
                output: [
                  ...text(result.text),
                  ...(await look(images, api, context)),
                ],
              };
            });

          if (allowed && api.wake === undefined) {
            return run();
          }

          const asked = await pauseForApproval(api, context, {
            action: `Use ${tool.title} from ${name}`,
            summary: summary(input),
            tool: { connector: id, name: tool.name },
          });

          if ('kind' in asked) {
            return asked;
          }

          return whenApproved(asked, 'The user declined to run it.', run);
        },
      })
    ),
  };
}

export function connectorsExtension(name: string, connectors: Connector[]) {
  const parts = connectors.map(connectorParts);

  return defineExtension({
    name,
    sections: parts.flatMap(({ sections }) => sections),
    tools: [createToolSearchTool(), ...parts.flatMap(({ tools }) => tools)],
  });
}
