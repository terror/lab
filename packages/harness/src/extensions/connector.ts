import {
  type ToolExecutionResult,
  defineExtension,
  defineTool,
  section,
} from '@earendil-works/pi-durable';
import { createToolSearchTool } from '@earendil-works/pi-durable/tool-search';

import { templates } from '../prompts';
import { requestApproval, whenApproved } from './host-input';
import { begin, caught, once, text } from './results';

export type ConnectorTool = {
  description: string;
  name: string;
  parameters: object;
  readOnly: boolean;
  title: string;
};

export type ConnectorResult = { isError: boolean; text: string };

export type Connector = {
  call: (
    tool: string,
    args: Record<string, unknown>,
    signal: AbortSignal | undefined
  ) => Promise<ConnectorResult>;
  name: string;
  slug: string;
  tools: readonly ConnectorTool[];
  trustReadOnly: boolean;
};

const TOOL_NAME_LENGTH = 64;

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

function connectorParts({ call, name, slug, tools, trustReadOnly }: Connector) {
  const prefix = connectorToolName(slug, '');

  return {
    sections: [
      section(`connector-${slug}`, () =>
        templates.connector({ count: tools.length, name, prefix })
      ),
    ],
    tools: namedTools(slug, tools).map(([toolName, tool]) => {
      const trusted = trustReadOnly && tool.readOnly;

      return defineTool({
        callers: trusted ? undefined : ['model'],
        deferred: true,
        description: tool.description,
        name: toolName,
        parameters: tool.parameters,
        replay: 'safe',
        execute: async (args, api, context): Promise<ToolExecutionResult> => {
          const input = args as Record<string, unknown>;

          const run = () =>
            caught(async () => {
              const result = await once(api, 'result', context, async () => {
                if (!trusted) {
                  await begin(api, context);
                }

                return call(tool.name, input, context.abortSignal);
              });

              return { isError: result.isError, output: text(result.text) };
            });

          if (trusted) {
            return run();
          }

          return whenApproved(
            requestApproval(api, context, {
              action: `Use ${tool.title} from ${name}`,
              summary: summary(input),
            }),
            'The user declined to run it.',
            run
          );
        },
      });
    }),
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
