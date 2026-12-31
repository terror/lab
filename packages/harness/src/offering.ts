import type { Message } from '@earendil-works/pi-ai';
import {
  type Agent,
  type ConversationId,
  GenerationTask,
  ToolTask,
  hook,
  type ToolExecutionApi,
  type Wrap,
} from '@earendil-works/pi-durable';

import { codemode } from './extensions/codemode';

export type HiddenTools = (
  conversationId: ConversationId,
  whenUnsure: 'show' | 'throw'
) => Promise<ReadonlySet<string>>;

type Named = { readonly name: string };

function offered(message: Message, hidden: ReadonlySet<string>): Message[] {
  if (message.role !== 'system') {
    return [message];
  }

  const { toolsAdded = [], toolsRemoved = [], ...rest } = message;

  const shown = ({ name }: Named) => !hidden.has(name);

  const added = toolsAdded.filter(shown);
  const removed = toolsRemoved.filter(shown);

  if (
    added.length === toolsAdded.length &&
    removed.length === toolsRemoved.length
  ) {
    return [message];
  }

  const empty =
    added.length === 0 &&
    removed.length === 0 &&
    rest.sections === undefined &&
    rest.content.length === 0;

  return empty
    ? []
    : [
        {
          ...rest,
          ...(added.length > 0 && { toolsAdded: added }),
          ...(removed.length > 0 && { toolsRemoved: removed }),
        },
      ];
}

function without(agent: Agent, hidden: ReadonlySet<string>): Agent {
  return {
    ...agent,
    callable: agent.callable.filter(({ name }) => !hidden.has(name)),
  };
}

export function offering(hiddenTools: HiddenTools) {
  const hooks = [
    hook(GenerationTask, {
      beforeRequest: async ({ messages }, api) => {
        const hidden = await hiddenTools(api.conversationId, 'show');

        return {
          messages: messages.flatMap((message) => offered(message, hidden)),
        };
      },
    }),
    hook(ToolTask, {
      beforeTool: async ({ name }, api) =>
        (await hiddenTools(api.conversationId, 'show')).has(name)
          ? { block: `${name} isn’t set up in this workspace.` }
          : undefined,
    }),
  ];

  const wraps: Wrap[] = [
    {
      kind: 'section',
      section: codemode.name,
      wrap: (section) => ({
        ...section,
        render: async (input, context) => {
          const hidden = await hiddenTools(input.conversationId, 'throw');

          return section.render(
            { ...input, agent: without(input.agent, hidden) },
            context
          );
        },
      }),
    },
    {
      kind: 'tool',
      tool: codemode.name,
      wrap: (tool) => ({
        ...tool,
        execute: (args, api, context) => {
          const agent: ToolExecutionApi['agent'] = async (asked) =>
            without(
              await api.agent(asked),
              await hiddenTools(api.conversationId, 'show')
            );

          const visible = Object.create(api, {
            agent: { value: agent },
          }) as ToolExecutionApi;

          return tool.execute(args, visible, context);
        },
      }),
    },
  ];

  return { hooks, wraps };
}
