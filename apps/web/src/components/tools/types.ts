import type { ApprovedAnswer } from '@/components/asks/approval-prompt';
import type { ToolRecord } from '@/lib/chat/tool-history';
import type { ToolResult } from '@/lib/chat/tool-results';
import type { ToolArgs, ToolDetails, ToolName } from '@lab/protocol/details';
import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';

export type CallStatus = ToolResult['status'] | 'running';

export type ToolView = {
  args: Record<string, unknown>;
  callId: string;
  details: unknown;
  history: readonly ToolRecord[];
  output: string;
  status: CallStatus;
};

export type TypedView<Name extends ToolName> = Omit<
  ToolView,
  'args' | 'details' | 'status'
> & {
  active: boolean;
  args: ToolArgs<Name>;
  details: ToolDetails<Name> | undefined;
};

type Work = 'painting' | 'running' | 'searching' | 'thinking' | 'writing';

type Render<View> = (view: View) => ReactNode;

export type Words<View> = string | ((view: View) => string);

export type Title<View> = { done: Words<View>; running: Words<View> };

type ToolLabel<View> = {
  actions?: ReactNode;
  approved?: (view: View, live: boolean) => ApprovedAnswer | undefined;
  declined?: string;
  icon: LucideIcon;
  quiet?: boolean;
  summary?: (view: View) => string | undefined;
  title: Title<View>;
  work: Work;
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
