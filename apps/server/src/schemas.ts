import type { Message } from '@earendil-works/pi-ai';
import { MODEL_THINKING_LEVELS } from '@earendil-works/pi-ai/providers/model-schema';
import type { RunFailureReason } from '@earendil-works/pi-durable';
import type { ToolName } from '@lab/harness/details';
import { PLAN_LIMIT, PLAN_STATUSES, STEP_LENGTH } from '@lab/harness/plan';
import {
  CHAT_SORTS,
  FONT_NAME,
  FONT_SIZE,
  type Preferences,
  type ShortcutCommand,
  THEMES,
} from '@lab/harness/preferences';

import { assertNever } from './assert';

export type ChatEvent = 'ops' | 'plan' | 'status' | 'value';

export type MacEvent = 'ready' | 'request';

export {
  PLAN_LIMIT,
  PLAN_STATUSES,
  STEP_LENGTH,
  type Plan,
  type PlanStatus,
  type PlanStep,
} from '@lab/harness/plan';
export {
  agentState,
  chatActivity,
  docKinds,
  inboxState,
  liveState,
} from '@lab/harness/activity';
export {
  cardExample,
  cardSignatures,
  cardText,
  withoutCards,
} from '@lab/harness/cards';
export {
  FONT_SIZE,
  SHORTCUT_COMMANDS,
  type Setting,
  type ShortcutCommand,
  type Shortcuts,
  defaultPreferences,
} from '@lab/harness/preferences';
export {
  APPROVED,
  type Approval,
  DENIED,
  type ToolDetails,
  type ToolError,
  type ToolErrorKind,
  type ToolIssue,
  type ToolName,
  appWriters,
  awaitsUser,
  isToolName,
  libraryKinds,
  readApproval,
  readDetails,
  readError,
  toolNames,
} from '@lab/harness/details';
import { z } from 'zod';

import { ATTACHMENT_NAME_LENGTH } from './lengths';

export const imageTypes = [
  'image/gif',
  'image/jpeg',
  'image/png',
  'image/webp',
] as const;

export const documentTypes = {
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  pdf: 'application/pdf',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
} as const;

export const MESSAGE_KIND = 'lab.message';

export const UNCHANGED_TOOL = 'schedule_unchanged' satisfies ToolName;

export type RunEnding = RunFailureReason | 'length_limit' | 'spend_limit';

export function messageEnding(
  message: Message | undefined
): RunEnding | undefined {
  if (!message) {
    return undefined;
  }

  switch (message.role) {
    case 'assistant':
      return message.stopReason === 'length' ? 'length_limit' : undefined;
    case 'system':
    case 'user':
      return undefined;
    case 'toolResult':
      return message.toolName === UNCHANGED_TOOL ? undefined : 'spend_limit';
    default:
      return assertNever(message);
  }
}

export const MAX_ATTACHMENT_TEXT = 4_000_000;

export const MAX_IMAGE_DATA = 8_000_000;

const CHARS_PER_TOKEN = 4;

const CONTEXT_SHARE = 0.5;

const DEFAULT_CONTEXT_WINDOW = 100_000;

export function attachmentTextLimit(contextWindow: number | undefined) {
  return Math.min(
    MAX_ATTACHMENT_TEXT,
    Math.floor(
      (contextWindow ?? DEFAULT_CONTEXT_WINDOW) *
        CHARS_PER_TOKEN *
        CONTEXT_SHARE
    )
  );
}

export const attachmentSchema = z.discriminatedUnion('type', [
  z.object({
    data: z.base64().max(MAX_IMAGE_DATA),
    mimeType: z.enum(imageTypes),
    libraryId: z.number().int().positive().optional(),
    name: z.string().max(ATTACHMENT_NAME_LENGTH),
    type: z.literal('image'),
  }),
  z.object({
    libraryId: z.number().int().positive().optional(),
    name: z.string().max(ATTACHMENT_NAME_LENGTH),
    text: z.string().max(MAX_ATTACHMENT_TEXT),
    type: z.literal('file'),
    uploadId: z.uuid().optional(),
  }),
]);

export type Attachment = z.infer<typeof attachmentSchema>;

export const sortSchema = z.enum(CHAT_SORTS);

export const HINT_LIMIT = 100;

export const shortcutSchema = z
  .string()
  .regex(
    /^CmdOrCtrl\+(Alt\+)?(Shift\+)?(Key[A-Z]|Digit[0-9]|Backslash|BracketLeft|BracketRight|Comma|Equal|Minus|Period|Quote|Semicolon|Slash)$/
  );

const shortcutsSchema = z
  .object({
    'new-chat': shortcutSchema,
    search: shortcutSchema,
    settings: shortcutSchema,
  } satisfies Record<ShortcutCommand, z.ZodType<string>>)
  .partial();

export const fontSchema = z.string().trim().regex(FONT_NAME);

export const preferencesSchema = z.object({
  chatSort: sortSchema,
  codeFont: fontSchema,
  font: fontSchema,
  fontSize: z.number().int().min(FONT_SIZE.min).max(FONT_SIZE.max),
  hints: z.array(z.string().min(1).max(64)).max(HINT_LIMIT),
  lineNumbers: z.boolean(),
  shortcuts: shortcutsSchema,
  theme: z.enum(THEMES),
}) satisfies z.ZodType<Preferences>;

export const thinkingLevelSchema = z.enum(MODEL_THINKING_LEVELS);

export const modelSchema = z.object({
  id: z.string().min(1),
  provider: z.string().min(1),
  thinkingLevel: thinkingLevelSchema.optional(),
});

export const planStepsSchema = z
  .array(
    z.object({
      status: z.enum(PLAN_STATUSES),
      text: z.string().trim().min(1).max(STEP_LENGTH),
    })
  )
  .max(PLAN_LIMIT);
