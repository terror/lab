import { BACKGROUND_CONTEXT } from '@earendil-works/chord/context';
import type { Message, Tool } from '@earendil-works/pi-ai';
import type { GenerationHooks, HookApi } from '@earendil-works/pi-durable';
import { expect, test } from 'bun:test';

import { offering } from './offering';

function tool(name: string): Tool {
  return { description: name, name, parameters: {} };
}

test('hidden tools leave no trace in a request', async () => {
  const { hooks } = offering(async () => new Set(['foo']));

  const generation = hooks[0]!.handlers as GenerationHooks;

  const system = { content: '', role: 'system' as const, timestamp: 0 };

  const user = { content: 'foo', role: 'user' as const, timestamp: 0 };

  const sections = { bar: 'baz' };

  const messages: Message[] = [
    { ...system, sections, toolsAdded: [tool('foo'), tool('bar')] },
    user,
    { ...system, toolsRemoved: [{ name: 'foo' }] },
    { ...system, toolsRemoved: [{ name: 'bar' }, { name: 'foo' }] },
    { ...system, sections, toolsAdded: [tool('foo')] },
    { ...system, toolsAdded: [tool('foo')] },
  ];

  const before = structuredClone(messages);

  const request = await generation.beforeRequest(
    { messages },
    { conversationId: 1 } as HookApi,
    BACKGROUND_CONTEXT
  );

  expect({ messages, request }).toEqual({
    messages: before,
    request: {
      messages: [
        { ...system, sections, toolsAdded: [tool('bar')] },
        user,
        { ...system, toolsRemoved: [{ name: 'bar' }] },
        { ...system, sections },
      ],
    },
  });
});
