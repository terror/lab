import type { Approval, ToolDetails, ToolName } from '@lab/server/schemas';
import { type LucideIcon } from 'lucide-react';
import { createContext, type ReactNode } from 'react';

export type ToolResult = {
  details?: unknown;
  output: string;
  span?: { end: number; start: number };
  status: 'done' | 'failed' | 'stopped';
};

export type CallStatus = ToolResult['status'] | 'running';

export type ToolProgress = {
  details?: unknown;
  output?: string;
  status: 'pending' | 'running' | 'done';
};

export type ToolRecord = {
  args: Record<string, unknown>;
  details: unknown;
  name: string;
};

export const ToolHistory = createContext<readonly ToolRecord[]>([]);

export const ToolConversation = createContext<number | undefined>(undefined);

export type ToolView = {
  active: boolean;
  args: Record<string, unknown>;
  callId: string;
  details: unknown;
  history: readonly ToolRecord[];
  output: string;
};

export type TypedView<Name extends ToolName> = Omit<ToolView, 'details'> & {
  approval: Approval | undefined;
  details: ToolDetails<Name> | undefined;
};

type Render<View> = (view: View) => ReactNode;

type ToolLabel<View> = {
  actions?: ReactNode;
  approved?: (view: View, live: boolean) => ReactNode;
  icon: LucideIcon;
  summary?: (view: View) => string | undefined;
  title: (view: View) => string;
  yields?: 'app' | 'file' | 'source';
};

export type FallbackRenderer = ToolLabel<ToolView> & {
  inline?: Render<ToolView>;
  preview?: Render<ToolView>;
};

export type ToolRenderer<Name extends ToolName> = ToolLabel<TypedView<Name>> &
  (
    | { inline: Render<TypedView<Name>>; preview?: Render<TypedView<Name>> }
    | { inline?: Render<TypedView<Name>>; preview: Render<TypedView<Name>> }
  );

export type ToolRenderers = { [Name in ToolName]: ToolRenderer<Name> };
