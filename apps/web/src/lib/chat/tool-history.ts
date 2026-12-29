import { createContext } from 'react';

export type ToolRecord = {
  args: Record<string, unknown>;
  details: unknown;
  name: string;
};

export const ToolHistory = createContext<readonly ToolRecord[]>([]);

export const ToolConversation = createContext<number | undefined>(undefined);
