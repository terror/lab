import { Conversation } from '@/components/chat/conversation';
import type { ComponentProps, ReactNode } from 'react';
import { expect, vi } from 'vitest';

import { FakeEventSource, renderWithRouter } from './helpers';

export const answering = { live: { run: {} } };

export function said(id: number, text: string, entry: object = {}) {
  return {
    conversationId: 1,
    data: { text },
    id,
    kind: 'lab.message',
    model: [{ content: text, role: 'user', timestamp: 0 }],
    ...entry,
  };
}

export function called(id: string, name: string, args: object = {}) {
  return { arguments: args, id, name, type: 'toolCall' };
}

export function replied(
  id: number,
  content: string | object[],
  message: object = {}
) {
  return {
    conversationId: 1,
    id,
    kind: 'pi.assistant',
    model: [
      {
        content:
          typeof content === 'string'
            ? [{ text: content, type: 'text' }]
            : content,
        role: 'assistant',
        timestamp: 0,
        ...message,
      },
    ],
  };
}

export function returned(
  id: number,
  { id: toolCallId, name: toolName }: ReturnType<typeof called>,
  text: string,
  message: object = {}
) {
  return {
    conversationId: 1,
    id,
    kind: 'pi.tool-result',
    model: [
      {
        content: [{ text, type: 'text' }],
        isError: false,
        role: 'toolResult',
        timestamp: 0,
        toolCallId,
        toolName,
        ...message,
      },
    ],
  };
}

export function emitChat(
  entries: object[],
  {
    live,
    ...value
  }: { before?: number; conversation?: { id: number }; live?: object } = {}
) {
  FakeEventSource.current?.emit('value', {
    conversation: { id: 1 },
    docs: { 'pi.live': live },
    entries,
    ...value,
  });
}

export function emitDoc(name: 'inbox' | 'live', doc: object) {
  FakeEventSource.current?.emit('ops', [['s', ['docs', `pi.${name}`], doc]]);
}

export function TestChat(props: Partial<ComponentProps<typeof Conversation>>) {
  return (
    <Conversation
      id={1}
      onAgent={() => undefined}
      onApp={() => undefined}
      onSide={() => undefined}
      {...props}
    />
  );
}

export async function openChat(
  chat: ReactNode = <TestChat />,
  options?: Parameters<typeof renderWithRouter>[1]
) {
  vi.stubGlobal('EventSource', FakeEventSource);

  FakeEventSource.current = undefined;

  const opened = await renderWithRouter(() => chat, options);

  await expect.poll(() => FakeEventSource.current).toBeDefined();

  return opened;
}

export async function painted() {
  await new Promise(requestAnimationFrame);
  await new Promise(requestAnimationFrame);
}
