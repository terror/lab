import { createContext, useContext } from 'react';

export type ToolRecord = {
  args: Record<string, unknown>;
  details: unknown;
  name: string;
};

export const ToolHistory = createContext<readonly ToolRecord[]>([]);

export const ToolConversation = createContext<number | undefined>(undefined);

export function useToolConversation() {
  const conversationId = useContext(ToolConversation);

  if (conversationId === undefined) {
    throw new Error(
      '`useToolConversation` must be used inside a `ToolConversation`'
    );
  }

  return conversationId;
}
